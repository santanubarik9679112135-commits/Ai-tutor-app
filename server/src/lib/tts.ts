import * as googleTTS from 'google-tts-api';
import type { LanguageMode } from '../../../shared/types.js';

type TtsLang = 'bn' | 'en' | 'hi';

const cache = new Map<string, Buffer>();
const MAX_CACHE_ENTRIES = 100;

function langForMode(mode: LanguageMode): TtsLang {
  if (mode === 'bengali') return 'bn';
  if (mode === 'hindi') return 'hi';
  return 'en';
}

function scriptOf(ch: string): TtsLang {
  const cp = ch.codePointAt(0) ?? 0;
  if (cp >= 0x0980 && cp <= 0x09ff) return 'bn';
  if (cp >= 0x0900 && cp <= 0x097f) return 'hi';
  return 'en';
}

function joinsPrevious(ch: string): boolean {
  return /[\s\p{P}\p{N}\u200c\u200d]/u.test(ch);
}

export function segmentText(text: string, mode: LanguageMode): { text: string; lang: TtsLang }[] {
  if (mode !== 'banglish') return [{ text, lang: langForMode(mode) }];

  const segments: { text: string; lang: TtsLang }[] = [];
  let current: { text: string; lang: TtsLang } | null = null;

  for (const ch of Array.from(text)) {
    if (joinsPrevious(ch)) {
      if (current) {
        current.text += ch;
      } else {
        current = { text: ch, lang: 'en' };
      }
      continue;
    }
    const lang = scriptOf(ch);
    if (!current || current.lang !== lang) {
      if (current && current.text.trim()) segments.push(current);
      current = { text: ch, lang };
    } else {
      current.text += ch;
    }
  }
  if (current && current.text.trim()) segments.push(current);

  return segments.length ? segments : [{ text, lang: 'en' }];
}

export async function synthesize(text: string, mode: LanguageMode): Promise<Buffer> {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) throw new Error('Nothing to speak');

  const key = `${mode}:${clean}`;
  const cached = cache.get(key);
  if (cached) return cached;

  const chunks: Buffer[] = [];
  for (const segment of segmentText(clean, mode)) {
    const parts = await googleTTS.getAllAudioBase64(segment.text, {
      lang: segment.lang,
      slow: false,
      timeout: 15000,
    });
    for (const part of parts) chunks.push(Buffer.from(part.base64, 'base64'));
  }

  if (!chunks.length) throw new Error('TTS returned no audio');

  const audio = Buffer.concat(chunks);
  cache.set(key, audio);
  if (cache.size > MAX_CACHE_ENTRIES) {
    const oldest = cache.keys().next().value;
    if (oldest) cache.delete(oldest);
  }
  return audio;
}
