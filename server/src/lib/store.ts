import { randomBytes } from 'node:crypto';
import { mkdir, readFile, rename, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

export type Validity = '1d' | '7d' | '30d' | 'lifetime';

export type AccessCode = {
  id: string;
  code: string;
  paid: boolean;
  validity: Validity;
  createdAt: string;
  expiresAt: string | null;
  blocked: boolean;
  lastUsedAt: string | null;
};

export type StoreData = {
  price: number;
  upiId: string;
  validity: Validity;
  codes: AccessCode[];
};

const FILE = process.env.BESTIE_DATA_FILE
  ? resolve(process.env.BESTIE_DATA_FILE)
  : fileURLToPath(new URL('../../../data/store.json', import.meta.url));

const ALPHABET = 'ABCDEFGHJKLMNPQRSTUVWXYZ23456789';
const DEFAULT_STORE: StoreData = {
  price: 0,
  upiId: process.env.BESTIE_UPI_ID || 'santanubarik@ybl',
  validity: '7d',
  codes: [],
};

let queue: Promise<unknown> = Promise.resolve();

async function load(): Promise<StoreData> {
  try {
    const raw = await readFile(FILE, 'utf8');
    const parsed = JSON.parse(raw) as Partial<StoreData>;
    return {
      price: typeof parsed.price === 'number' && Number.isFinite(parsed.price) ? parsed.price : DEFAULT_STORE.price,
      upiId: typeof parsed.upiId === 'string' && parsed.upiId ? parsed.upiId : DEFAULT_STORE.upiId,
      validity:
        parsed.validity === '1d' || parsed.validity === '7d' || parsed.validity === '30d' || parsed.validity === 'lifetime'
          ? parsed.validity
          : DEFAULT_STORE.validity,
      codes: Array.isArray(parsed.codes) ? (parsed.codes as AccessCode[]) : [],
    };
  } catch {
    return { ...DEFAULT_STORE, codes: [] };
  }
}

async function save(data: StoreData): Promise<void> {
  await mkdir(dirname(FILE), { recursive: true });
  const tmp = `${FILE}.${process.pid}.tmp`;
  await writeFile(tmp, JSON.stringify(data, null, 2), 'utf8');
  await rename(tmp, FILE);
}

async function mutate<T>(fn: (data: StoreData) => T | Promise<T>): Promise<T> {
  const task = queue.then(async () => {
    const data = await load();
    const result = await fn(data);
    await save(data);
    return result;
  });
  queue = task.catch(() => {});
  return task;
}

export function priceLabel(price: number): string {
  return price === 0 ? 'FREE' : `₹${price}`;
}

export async function publicConfig() {
  const { price, upiId, validity } = await load();
  return { price, upiId, priceLabel: priceLabel(price), validity };
}

export async function updateConfig(input: { price?: unknown; upiId?: unknown; validity?: unknown }) {
  return mutate((data) => {
    if (input.price !== undefined) {
      const price = Number(input.price);
      if (!Number.isFinite(price) || price < 0 || price > 1000000) throw new Error('Price must be between 0 and 1000000');
      data.price = Math.round(price);
    }
    if (input.upiId !== undefined) {
      const upiId = String(input.upiId).trim();
      if (!upiId || upiId.length > 120) throw new Error('UPI ID must be 1-120 characters');
      data.upiId = upiId;
    }
    if (input.validity !== undefined) {
      const v = input.validity;
      if (v === '1d' || v === '7d' || v === '30d' || v === 'lifetime') {
        data.validity = v;
      }
    }
    return publicConfigFrom(data);
  });
}

function publicConfigFrom(data: StoreData) {
  return { price: data.price, upiId: data.upiId, priceLabel: priceLabel(data.price), validity: data.validity };
}

function daysFromNow(days: number): string {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000).toISOString();
}

function makeCode(codes: AccessCode[]): string {
  for (;;) {
    const bytes = randomBytes(8);
    let raw = '';
    for (const byte of bytes) raw += ALPHABET[byte % ALPHABET.length];
    const code = `${raw.slice(0, 4)}-${raw.slice(4)}`;
    if (!codes.some((c) => c.code === code)) return code;
  }
}

export async function generateCode(input: { validity?: unknown; paid?: unknown }): Promise<AccessCode> {
  const validity: Validity =
    input.validity === '1d' || input.validity === '7d' || input.validity === '30d' || input.validity === 'lifetime'
      ? input.validity
      : '30d';
  const paid = input.paid === undefined ? true : Boolean(input.paid);

  return mutate((data) => {
    const code: AccessCode = {
      id: randomBytes(6).toString('hex'),
      code: makeCode(data.codes),
      paid,
      validity,
      createdAt: new Date().toISOString(),
      expiresAt: validity === 'lifetime' ? null : daysFromNow(validity === '1d' ? 1 : validity === '7d' ? 7 : 30),
      blocked: false,
      lastUsedAt: null,
    };
    data.codes.unshift(code);
    return code;
  });
}

export async function submitUtr(rawUtr: string): Promise<AccessCode> {
  const utr = rawUtr.trim();
  if (!/^\d{12}$/.test(utr)) {
    throw new Error('UTR number must be exactly 12 digits');
  }

  return mutate((data) => {
    const existing = data.codes.find((c) => c.code === utr);
    if (existing) {
      if (existing.blocked) throw new Error('This UTR has been blocked');
      if (existing.expiresAt && Date.parse(existing.expiresAt) <= Date.now()) {
        throw new Error('This UTR has expired');
      }
      existing.lastUsedAt = new Date().toISOString();
      return existing;
    }

    const validity = data.validity || '7d';
    const expiresAt = validity === 'lifetime' ? null : daysFromNow(validity === '1d' ? 1 : validity === '7d' ? 7 : 30);

    const code: AccessCode = {
      id: randomBytes(6).toString('hex'),
      code: utr,
      paid: data.price > 0,
      validity,
      createdAt: new Date().toISOString(),
      expiresAt,
      blocked: false,
      lastUsedAt: new Date().toISOString(),
    };
    data.codes.unshift(code);
    return code;
  });
}

export async function grantFreeAccessCode(): Promise<AccessCode> {
  return mutate((data) => {
    const freeCode = `FREE-${randomBytes(4).toString('hex').toUpperCase()}`;
    const validity = data.validity || '7d';
    const expiresAt = validity === 'lifetime' ? null : daysFromNow(validity === '1d' ? 1 : validity === '7d' ? 7 : 30);
    const code: AccessCode = {
      id: randomBytes(6).toString('hex'),
      code: freeCode,
      paid: false,
      validity,
      createdAt: new Date().toISOString(),
      expiresAt,
      blocked: false,
      lastUsedAt: new Date().toISOString(),
    };
    data.codes.unshift(code);
    return code;
  });
}

export async function listCodes(): Promise<AccessCode[]> {
  return (await load()).codes;
}

export async function setBlocked(id: string, blocked: boolean): Promise<AccessCode | null> {
  return mutate((data) => {
    const code = data.codes.find((c) => c.id === id);
    if (!code) return null;
    code.blocked = blocked;
    return code;
  });
}

export async function deleteCode(id: string): Promise<boolean> {
  return mutate((data) => {
    const index = data.codes.findIndex((c) => c.id === id);
    if (index < 0) return false;
    data.codes.splice(index, 1);
    return true;
  });
}

export function codeStatus(code: AccessCode): 'active' | 'blocked' | 'expired' {
  if (code.blocked) return 'blocked';
  if (code.expiresAt && Date.parse(code.expiresAt) <= Date.now()) return 'expired';
  return 'active';
}

export async function checkCode(raw: string): Promise<{ ok: boolean; reason?: string; code?: string }> {
  const value = raw.trim().toUpperCase();
  if (!value) return { ok: false, reason: 'Enter an access code' };
  const code = (await load()).codes.find((c) => c.code.toUpperCase() === value);
  if (!code) return { ok: false, reason: 'Invalid access code or UTR' };
  const status = codeStatus(code);
  if (status === 'blocked') return { ok: false, reason: 'This access code / UTR is blocked' };
  if (status === 'expired') return { ok: false, reason: 'This access code / UTR has expired' };
  return { ok: true, code: code.code };
}

export async function markUsed(raw: string): Promise<void> {
  await mutate((data) => {
    const code = data.codes.find((c) => c.code.toUpperCase() === raw.trim().toUpperCase());
    if (code) code.lastUsedAt = new Date().toISOString();
  });
}
