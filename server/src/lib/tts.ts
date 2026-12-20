import * as googleTTS from 'google-tts-api';
import ffmpegPath from 'ffmpeg-static';
import { execFile } from 'node:child_process';
import { randomUUID } from 'node:crypto';
import { mkdtemp, readFile, rm, writeFile } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { promisify } from 'node:util';
import type { LanguageMode } from '../../../shared/types.js';
import { EdgeTTS } from 'node-edge-tts';

type TtsLang = 'bn' | 'en' | 'hi';

const execFileAsync = promisify(execFile);
const BENGALI_RATE = 1.25;
const cache = new Map<string, Buffer>();
const MAX_CACHE_ENTRIES = 100;

async function speedUpMp3(input: Buffer, rate: number): Promise<Buffer> {
  if (!ffmpegPath) return input;
  const dir = await mkdtemp(join(tmpdir(), `smart-ai-tutor-tts-${randomUUID()}-`));
  const source = join(dir, 'source.mp3');
  const target = join(dir, 'speed.mp3');
  try {
    await writeFile(source, input);
    await execFileAsync(
      ffmpegPath,
      ['-y', '-i', source, '-filter:a', `atempo=${rate}`, '-codec:a', 'libmp3lame', '-q:a', '4', target],
      { maxBuffer: 8 * 1024 * 1024 },
    );
    return await readFile(target);
  } catch (err) {
    console.warn('ffmpeg speed-up failed, using normal speed audio:', err);
    return input;
  } finally {
    await rm(dir, { recursive: true, force: true });
  }
}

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

export async function synthesize(text: string, mode: LanguageMode, personaId = 'girlfriend'): Promise<Buffer> {
  const clean = text.replace(/\s+/g, ' ').trim();
  if (!clean) throw new Error('Nothing to speak');

  const key = `${personaId}:${mode}:${clean}`;
  const cached = cache.get(key);
  if (cached) return cached;

  try {
    const segments = segmentText(clean, mode);
    const audioChunks: Buffer[] = [];
    for (const seg of segments) {
      const isEng = seg.lang === 'en';
      const voice = isEng
        ? (personaId === 'girlfriend' ? 'en-IN-NeerjaNeural' : 'en-IN-PrabhatNeural')
        : (personaId === 'girlfriend' ? 'bn-IN-TanishaaNeural' : 'bn-IN-BashkarNeural');
      const rate = isEng ? '-5%' : '+0%';
      const lang = isEng ? 'en-IN' : 'bn-IN';

      const dir = await mkdtemp(join(tmpdir(), `bestie-edge-tts-${randomUUID()}-`));
      const outPath = join(dir, 'output.mp3');
      try {
        const tts = new EdgeTTS({ voice, lang, rate });
        await tts.ttsPromise(seg.text, outPath);
        const chunk = await readFile(outPath);
        audioChunks.push(chunk);
      } finally {
        await rm(dir, { recursive: true, force: true });
      }
    }
    const audio = Buffer.concat(audioChunks);
    cache.set(key, audio);
    if (cache.size > MAX_CACHE_ENTRIES) {
      const oldest = cache.keys().next().value;
      if (oldest) cache.delete(oldest);
    }
    return audio;
  } catch (edgeErr) {
    console.warn('Edge TTS multi-segment failed, falling back to google-tts-api:', edgeErr);
  }

  const chunks: Buffer[] = [];
  for (const segment of segmentText(clean, mode)) {
    const parts = await googleTTS.getAllAudioBase64(segment.text, {
      lang: segment.lang,
      slow: false,
      timeout: 15000,
    });
    for (const part of parts) {
      const audio = Buffer.from(part.base64, 'base64');
      chunks.push(segment.lang === 'bn' ? await speedUpMp3(audio, BENGALI_RATE) : audio);
    }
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
