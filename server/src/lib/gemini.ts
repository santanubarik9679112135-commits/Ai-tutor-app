const BASE = 'https://generativelanguage.googleapis.com/v1beta/models';
const FALLBACK_MODELS = ['gemini-2.5-flash', 'gemini-2.0-flash', 'gemini-3.5-flash-lite', 'gemini-1.5-flash'];

export function apiKey(override?: string): string {
  const key = override?.trim() || process.env.GEMINI_API_KEY;
  if (!key) throw new Error('GEMINI_API_KEY is not set');
  return key;
}

export type Part =
  | { text: string }
  | { inline_data: { mime_type: string; data: string } };

export type Content = { role: 'user' | 'model'; parts: Part[] };

export function chatModel(): string {
  return process.env.CHAT_MODEL || 'gemini-2.5-flash';
}

export function sttModel(): string {
  return process.env.STT_MODEL || 'gemini-3.5-transcribe';
}

type GenerateArgs = {
  model: string;
  contents: Content[];
  systemInstruction?: string;
  temperature?: number;
  maxTokens?: number;
  responseMimeType?: string;
  apiKey?: string;
};

function normalizeContents(contents: Content[]): Content[] {
  const out: Content[] = [];
  for (const c of contents) {
    const last = out[out.length - 1];
    if (last && last.role === c.role) last.parts.push(...c.parts);
    else out.push({ role: c.role, parts: [...c.parts] });
  }
  return out;
}

function errorMessage(status: number, raw: string): string {
  try {
    const json = JSON.parse(raw);
    return json?.error?.message || raw;
  } catch {
    return raw;
  }
}

async function postGenerate(model: string, body: string, key: string): Promise<{ status: number; text: string }> {
  try {
    const res = await fetch(`${BASE}/${encodeURIComponent(model)}:generateContent`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-goog-api-key': key,
      },
      body,
    });
    return { status: res.status, text: await res.text() };
  } catch (err: any) {
    return { status: 503, text: err?.message || 'Network error' };
  }
}

async function postGenerateWithRetry(model: string, body: string, key: string): Promise<{ status: number; text: string }> {
  for (let attempt = 1; attempt <= 2; attempt++) {
    const res = await postGenerate(model, body, key);
    if (res.status === 200 || (res.status >= 200 && res.status < 300) || (res.status !== 503 && res.status !== 429)) {
      return res;
    }
    if (attempt === 1) {
      await new Promise((r) => setTimeout(r, 1000));
    }
  }
  return await postGenerate(model, body, key);
}

export async function generateContent(args: GenerateArgs): Promise<any> {
  const { model, contents, systemInstruction, temperature, maxTokens, responseMimeType } = args;
  const key = apiKey(args.apiKey);

  const generationConfig: Record<string, unknown> = {};
  if (temperature !== undefined) generationConfig.temperature = temperature;
  if (maxTokens) generationConfig.maxOutputTokens = maxTokens;
  if (responseMimeType) generationConfig.responseMimeType = responseMimeType;

  const body = JSON.stringify({
    contents: normalizeContents(contents),
    ...(systemInstruction ? { systemInstruction: { parts: [{ text: systemInstruction }] } } : {}),
    ...(Object.keys(generationConfig).length ? { generationConfig } : {}),
  });

  const modelsToTry = Array.from(new Set([model, ...FALLBACK_MODELS]));
  let lastResult: { status: number; text: string } | null = null;

  for (const m of modelsToTry) {
    let result = await postGenerateWithRetry(m, body, key);
    lastResult = result;
    if (result.status >= 200 && result.status < 300) {
      try {
        return JSON.parse(result.text);
      } catch {
        // continue on parse error
      }
    }
    if (result.status === 503 || result.status === 429 || result.status === 404 || result.status >= 500) {
      await new Promise((r) => setTimeout(r, 1000));
      continue;
    }
    if (result.status >= 400 && result.status < 500 && result.status !== 429) {
      throw new Error(`Gemini ${result.status}: ${errorMessage(result.status, result.text).slice(0, 500)}`);
    }
  }

  if (lastResult) {
    throw new Error(`Gemini ${lastResult.status}: ${errorMessage(lastResult.status, lastResult.text).slice(0, 500)}`);
  }
  throw new Error('Gemini generation failed across all fallback models');
}

export async function chatCompletion(args: GenerateArgs): Promise<string> {
  const json = await generateContent(args);
  const parts = json?.candidates?.[0]?.content?.parts;
  const text = Array.isArray(parts)
    ? parts
        .map((p: any) => (typeof p?.text === 'string' ? p.text : ''))
        .join('')
        .trim()
    : '';
  if (!text) {
    const finish = json?.candidates?.[0]?.finishReason;
    const blocked = json?.promptFeedback?.blockReason;
    throw new Error(
      `Empty Gemini completion${finish ? ` (${finish})` : ''}${blocked ? ` (blocked: ${blocked})` : ''}`,
    );
  }
  return text;
}

export function inlineData(dataUrl: string, fallbackMime = 'image/jpeg'): Part {
  const match = /^data:([^;,]+);base64,([\s\S]+)$/.exec(dataUrl);
  const mime = match?.[1] || fallbackMime;
  const data = match?.[2] || dataUrl;
  return { inline_data: { mime_type: mime, data } };
}
