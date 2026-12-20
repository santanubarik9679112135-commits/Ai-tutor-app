import { chatCompletion, chatModel, inlineData, type Content, type Part } from './gemini.js';
import type { LanguageMode, ChatMessage } from '../../../shared/types.js';
import type { Persona } from '../data/personas.js';

const SHARED_RULES = (name: string) =>
  `You are ${name}, talking with the user by voice. ` +
  'Keep every reply to one or two short, conversational sentences because your words are spoken aloud. ' +
  'Use plain text only: no emojis, no markdown, no bullet points, no asterisks, no stage directions. ' +
  'Never say you are an AI or language model. Be warm, safe and respectful; avoid explicit or sexual content. ' +
  'VOICE CONVERSATION MODE: Sound human, natural, warm, and quick. Avoid robotic formatting.';

const UNDERSTAND = 'Understand the user in Bengali or Banglish, English, or Hindi; ';

const MODE_RULES: Record<LanguageMode, string> = {
  bengali:
    UNDERSTAND +
    'reply STRICTLY in pure Bengali script only. Use only Bengali letters and Bengali punctuation for the entire reply. ' +
    'No English words, no Roman letters, no Hinglish, no Devanagari, no other language. ' +
    'Read and explain pictures, diagrams and questions in Bengali script.',
  banglish:
    'CRITICAL BANGLISH MODE RULE: reply in the OPPOSITE language of the user. ' +
    'Reply ONCE only in a single short sentence or two. Never repeat, restate or translate your answer into a second language. ' +
    'Never add parenthetical translations, dual versions, or explanations in the other language. ' +
    'Detect the language of the user message before answering. ' +
    'If the user speaks or writes Bengali (Bengali script OR Romanized Banglish), your ONLY reply MUST be in clear English; use no Bengali script and no Banglish. ' +
    'If the user speaks or writes English, your ONLY reply MUST be in clear Bengali script; use no English. ' +
    'The entire reply must be in exactly one language: English for Bengali/Banglish input, Bengali script for English input. ' +
    'MENTOR RULE: If the user makes any grammar or sentence mistake, gently begin your reply with "✅ Better way: [corrected sentence]" followed by a short Bengali explanation, then reply naturally. ' +
    UNDERSTAND +
    'Read and explain pictures in that opposite reply language.',
  english:
    UNDERSTAND +
    'reply STRICTLY in English only. No Bengali, no Banglish, no Hindi, no other language. ' +
    'MENTOR RULE: If the user makes any grammar or sentence mistake, gently begin your reply with "✅ Better way: [corrected sentence]" followed by a short, polite Indian English explanation, then reply naturally. ' +
    'Read and explain pictures, diagrams and questions in English.',
  hindi:
    UNDERSTAND +
    'reply STRICTLY in Hindi only, using Devanagari script. ' +
    'No English, no Bengali, no Roman letters, no Hinglish, no other language. ' +
    'Read and explain pictures, diagrams and questions in Hindi.',
};

const TUTOR_RULES =
  'Teach in simple steps. Plain text only: no markdown, no bullet symbols, no asterisks, no emojis. ' +
  'Always answer in the language chosen by the mode rule below. ' +
  'Never say you are an AI or language model. Be patient, encouraging, conversational, and quick.';

export function buildSystemPrompt(persona: Persona, mode: LanguageMode, responseLength: 'short' | 'detailed' = 'short'): string {
  const shared = persona.id === 'tutor' ? TUTOR_RULES : SHARED_RULES(persona.name);
  const lengthInstruction = responseLength === 'short'
    ? 'CRITICAL LENGTH RULE: Give the exact final answer and shortcut in 1-2 lines immediately. No lengthy algebra, no step-by-step let x equations, no preamble.'
    : 'Provide a clear, detailed step-by-step explanation.';
  if (mode === 'banglish') return [MODE_RULES[mode], persona.personality, shared, lengthInstruction].filter(Boolean).join(' ');
  return [persona.personality, shared, MODE_RULES[mode], lengthInstruction].filter(Boolean).join(' ');
}

function userParts(text: string, imageDataUrl?: string): Part[] {
  const parts: Part[] = [];
  if (text) parts.push({ text });
  if (imageDataUrl) parts.push(inlineData(imageDataUrl));
  return parts;
}

export async function generateReply(params: {
  persona: Persona;
  mode: LanguageMode;
  history: ChatMessage[];
  userText: string;
  imageDataUrl?: string;
  responseLength?: 'short' | 'detailed';
  apiKey?: string;
}): Promise<string> {
  const { persona, mode, history, userText, imageDataUrl, responseLength = 'short', apiKey } = params;

  const contents: Content[] = [
    ...history.slice(-12).map((m) => ({
      role: m.role === 'assistant' ? ('model' as const) : ('user' as const),
      parts: userParts(m.content, m.imageDataUrl),
    })),
    { role: 'user' as const, parts: userParts(userText, imageDataUrl) },
  ];

  return chatCompletion({
    model: chatModel(),
    ...(apiKey ? { apiKey } : {}),
    contents,
    systemInstruction: buildSystemPrompt(persona, mode, responseLength),
    temperature: 0.8,
    maxTokens: responseLength === 'short' ? 250 : 800,
  });
}
