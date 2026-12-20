import type {
  AccessCode,
  ChatMessage,
  GreetingResponse,
  LanguageMode,
  PersonaCard,
  PublicConfig,
  ReferralSubmission,
  TurnResponse,
  Validity,
} from '../../shared/types';
import { getAccessCode, getUserKey } from './session';

async function jsonOrThrow<T>(res: Response): Promise<T> {
  if (!res.ok) {
    let message = `Request failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
  return res.json() as Promise<T>;
}

function appHeaders(): Record<string, string> {
  const headers: Record<string, string> = {};
  const code = getAccessCode();
  const key = getUserKey();
  if (code) headers['x-access-code'] = code;
  if (key) headers['x-user-gemini-key'] = key;
  return headers;
}

function adminHeaders(password: string): Record<string, string> {
  return { 'x-admin-password': password };
}

export async function fetchPublicConfig(): Promise<PublicConfig> {
  return jsonOrThrow<PublicConfig>(await fetch('/api/public/config'));
}

export async function verifyAccess(code: string): Promise<{ ok: boolean; code: string }> {
  return jsonOrThrow<{ ok: boolean; code: string }>(
    await fetch('/api/public/verify', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ code }),
    }),
  );
}

export async function submitFreeAccess(): Promise<{ ok: boolean; code: string }> {
  return jsonOrThrow<{ ok: boolean; code: string }>(
    await fetch('/api/public/free-access', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
    }),
  );
}

export async function submitUtrNumber(utr: string, name: string, phone: string): Promise<{ ok: boolean; code: string }> {
  return jsonOrThrow<{ ok: boolean; code: string }>(
    await fetch('/api/public/submit-utr', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ utr, name, phone }),
    }),
  );
}

export async function submitReferral(params: {
  name: string;
  phone: string;
  referralCode: string;
}): Promise<{ status: 'trial' | 'pending'; message: string; code: string }> {
  return jsonOrThrow<{ status: 'trial' | 'pending'; message: string; code: string }>(
    await fetch('/api/public/submit-referral', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    }),
  );
}

export async function fetchPersonas(): Promise<PersonaCard[]> {
  return jsonOrThrow<PersonaCard[]>(await fetch('/api/personas', { headers: appHeaders() }));
}

export async function fetchGreeting(persona: string, mode: LanguageMode): Promise<GreetingResponse> {
  return jsonOrThrow<GreetingResponse>(
    await fetch(`/api/greeting?persona=${encodeURIComponent(persona)}&mode=${mode}`, { headers: appHeaders() }),
  );
}

export async function fetchSpeech(text: string, mode: LanguageMode, persona: string): Promise<Blob> {
  const res = await fetch('/api/speak', {
    method: 'POST',
    headers: { ...appHeaders(), 'Content-Type': 'application/json' },
    body: JSON.stringify({ text, mode, persona }),
  });
  if (!res.ok) {
    let message = `Speech failed (${res.status})`;
    try {
      const body = await res.json();
      if (body?.error) message = body.error;
    } catch {
      /* ignore */
    }
    throw new Error(message);
  }
  return res.blob();
}

export async function submitTurn(params: {
  persona: string;
  mode: LanguageMode;
  history: ChatMessage[];
  text?: string;
  imageDataUrl?: string;
  responseLength?: 'short' | 'detailed';
}): Promise<TurnResponse> {
  return jsonOrThrow<TurnResponse>(
    await fetch('/api/turn', {
      method: 'POST',
      headers: { ...appHeaders(), 'Content-Type': 'application/json' },
      body: JSON.stringify(params),
    }),
  );
}

export async function adminFetchConfig(password: string): Promise<PublicConfig> {
  return jsonOrThrow<PublicConfig>(await fetch('/api/admin/config', { headers: adminHeaders(password) }));
}

export async function adminUpdateConfig(
  password: string,
  price: number,
  upiId: string,
  validity: Validity,
): Promise<PublicConfig> {
  return jsonOrThrow<PublicConfig>(
    await fetch('/api/admin/config', {
      method: 'PUT',
      headers: { ...adminHeaders(password), 'Content-Type': 'application/json' },
      body: JSON.stringify({ price, upiId, validity }),
    }),
  );
}

export async function adminFetchCodes(password: string): Promise<AccessCode[]> {
  return jsonOrThrow<AccessCode[]>(await fetch('/api/admin/codes', { headers: adminHeaders(password) }));
}

export async function adminGenerateCode(
  password: string,
  validity: Validity,
  paid: boolean,
): Promise<AccessCode> {
  return jsonOrThrow<AccessCode>(
    await fetch('/api/admin/codes', {
      method: 'POST',
      headers: { ...adminHeaders(password), 'Content-Type': 'application/json' },
      body: JSON.stringify({ validity, paid }),
    }),
  );
}

export async function adminSetBlocked(password: string, id: string, blocked: boolean): Promise<AccessCode> {
  return jsonOrThrow<AccessCode>(
    await fetch(`/api/admin/codes/${encodeURIComponent(id)}/${blocked ? 'block' : 'unblock'}`, {
      method: 'POST',
      headers: adminHeaders(password),
    }),
  );
}

export async function adminDeleteCode(password: string, id: string): Promise<{ ok: boolean }> {
  return jsonOrThrow<{ ok: boolean }>(
    await fetch(`/api/admin/codes/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(password),
    }),
  );
}

export async function adminFetchReferrals(password: string): Promise<ReferralSubmission[]> {
  return jsonOrThrow<ReferralSubmission[]>(await fetch('/api/admin/referrals', { headers: adminHeaders(password) }));
}

export async function adminUpdateReferralStatus(
  password: string,
  id: string,
  status: 'approved' | 'rejected' | 'revoked',
): Promise<ReferralSubmission> {
  return jsonOrThrow<ReferralSubmission>(
    await fetch(`/api/admin/referrals/${encodeURIComponent(id)}/status`, {
      method: 'POST',
      headers: { ...adminHeaders(password), 'Content-Type': 'application/json' },
      body: JSON.stringify({ status }),
    }),
  );
}

export async function adminDeleteReferral(password: string, id: string): Promise<{ ok: boolean }> {
  return jsonOrThrow<{ ok: boolean }>(
    await fetch(`/api/admin/referrals/${encodeURIComponent(id)}`, {
      method: 'DELETE',
      headers: adminHeaders(password),
    }),
  );
}
