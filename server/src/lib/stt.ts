import { chatCompletion, sttModel } from './gemini.js';

const STT_PROMPT =
  'Transcribe the speech in this audio exactly as spoken. ' +
  'The speaker may use Bengali, Banglish, English, Hindi, Hinglish, or mix them. ' +
  'Write everything in Latin/Roman script only — Bengali becomes Banglish and Hindi becomes Hinglish; ' +
  'never use Bengali or Devanagari script. ' +
  'For example write "kya haal hai yaar", not "क्या हाल है यार", and "kemon achho", not "কেমন আছো". ' +
  'Do not translate. Return only the transcript text.';

export async function transcribe(wavBase64: string, model = sttModel(), apiKeyOverride?: string): Promise<string> {
  const text = await chatCompletion({
    model,
    ...(apiKeyOverride ? { apiKey: apiKeyOverride } : {}),
    contents: [
      {
        role: 'user',
        parts: [
          { text: STT_PROMPT },
          { inline_data: { mime_type: 'audio/wav', data: wavBase64 } },
        ],
      },
    ],
    temperature: 0,
    maxTokens: 300,
  });

  return text.trim();
}
