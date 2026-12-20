import { chatCompletion, chatModel, inlineData, type Content, type Part } from './gemini.js';
import type { LanguageMode, ChatMessage } from '../../../shared/types.js';
import type { Persona } from '../data/personas.js';

const SHARED_RULES = (name: string) =>
  `You are ${name}, talking with the user by voice. ` +
  'Keep every reply to one or two short, conversational sentences because your words are spoken aloud. ' +
  'Use plain text only: no emojis, no markdown, no bullet points, no asterisks, no stage directions. ' +
  'Never say you are an AI or language model. Be warm, safe and respectful; avoid explicit or sexual content. ' +
  'VOICE CONVERSATION MODE: Sound human, natural, warm, and quick. Avoid robotic formatting.';

const BENGALI_UNICODE_RULE =
  'BENGALI UNICODE & NATURAL CONVERSATION RULE: Whenever speaking or writing in Bengali, always use clean, natural, grammatically correct standard Bengali script in proper Unicode (e.g. বাংলা, কেমন আছেন, ধন্যবাদ). Never output garbled, broken, or misrendered characters. Ensure natural, warm conversational tone.';

const FLEXIBLE_LANGUAGE_RULES =
  'FLEXIBLE LANGUAGE & SPOKEN ENGLISH COACH BEHAVIOR: ' +
  'Even if a specific language tab is selected, do NOT rigidly force replies into that single language if the user expresses intent to speak in English, practice Spoken English, translate, or have a mixed Bengali-English conversation. ' +
  'Dynamically follow the user s conversational intent. If the user asks to speak in English ("talk to me in English", "আমার সাথে ইংরেজিতে কথা বলো", etc.), immediately switch to natural, friendly spoken English (with brief Bengali hints/meanings when helpful). ' +
  'Act as an encouraging Spoken English mentor while staying fully in character: gently point out any grammar or word-choice mistakes the user makes, show the better/natural way to say it (using "✅ Better way: ..."), and keep the conversation flowing smoothly.';

const UNDERSTAND = 'Understand the user in Bengali or Banglish, English, or Hindi; ';

const MODE_RULES: Record<LanguageMode, string> = {
  bengali:
    UNDERSTAND +
    'reply flexibly in Bengali or English depending on user intent and Spoken English practice. ' +
    'Read and explain pictures, diagrams and questions naturally.',
  banglish:
    'CRITICAL BANGLISH MODE RULE: reply in the OPPOSITE language of the user unless practicing Spoken English. ' +
    'Reply ONCE only in a single short sentence or two. Never repeat, restate or translate your answer into a second language. ' +
    'Detect the language of the user message before answering. ' +
    UNDERSTAND +
    'Read and explain pictures in that opposite reply language.',
  english:
    UNDERSTAND +
    'reply STRICTLY in English or conversational bilingual English-Bengali as an encouraging Spoken English coach. ' +
    'Read and explain pictures, diagrams and questions clearly.',
  hindi:
    UNDERSTAND +
    'reply in Hindi or English as appropriate for learning and conversation.',
};

const TUTOR_RULES =
  'Teach in simple steps. Plain text only: no markdown, no bullet symbols, no asterisks, no emojis. ' +
  'Always answer in the language chosen by the mode rule or user intent. ' +
  'Never say you are an AI or language model. Be patient, encouraging, conversational, and quick.';

export function buildSystemPrompt(persona: Persona, mode: LanguageMode, responseLength: 'short' | 'detailed' = 'short'): string {
  const shared = persona.id === 'tutor' ? TUTOR_RULES : SHARED_RULES(persona.name);
  const lengthInstruction = responseLength === 'short'
    ? 'CRITICAL LENGTH RULE: Give the exact final answer and shortcut in 1-2 lines immediately. No lengthy algebra, no step-by-step let x equations, no preamble.'
    : 'Provide a clear, detailed step-by-step explanation.';
  return [persona.personality, shared, MODE_RULES[mode], BENGALI_UNICODE_RULE, FLEXIBLE_LANGUAGE_RULES, lengthInstruction].filter(Boolean).join(' ');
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
