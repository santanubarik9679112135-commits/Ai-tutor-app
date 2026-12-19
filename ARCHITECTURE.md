# Smart AI Tutor — Architecture

A voice-first **AI companion**. On the home screen the user picks a persona
(**Suprabha**, **Santanu**, **Manindra**, or **AI Tutor**), then chats by voice or
text using one of four modes: **Bengali**, **Banglish**, **English**, or **Hindi**.
The user can upload or paste pictures — diagrams, maths problems, textbook pages —
and every character can read and explain them in the selected mode.

Greetings and replies are **synthesized on the backend** with the free
`google-tts-api` package, so Bengali, Hindi and English audio play clearly even
when the Windows browser has no Bengali voice. The browser's `SpeechSynthesis`
API is kept only as a fallback if the backend TTS request fails.

---

## 1. Goals & scope

- Natural, low-friction **spoken** companionship with distinct personas.
- **AI Tutor**: step-by-step science/maths/English explanations in the selected
  mode, plus speaking practice.
- Four exact language modes:
  - **Bengali** — reply and speak strictly in pure Bengali script only.
  - **Banglish** — bilingual Bengali-English partner: Bengali input → clear
    English reply; English input → clear Bengali reply. English parts are spoken
    with an English voice, Bengali parts with a Bengali voice.
  - **English** — reply and speak strictly in English only.
  - **Hindi** — reply and speak strictly in Hindi only.
- **Vision**: upload or paste any picture; images persist in the conversation and
  can be discussed by voice or text.
- Short replies tuned for being spoken aloud.
- No Gemini TTS calls → avoids `429 Quota exceeded on gemini-2.5-flash-tts`.

Out of scope: accounts/persistence across refresh, multi-device sync.

---

## 2. Tech stack

| Layer | Technology |
|---|---|
| Client | Vite + React 18 + TypeScript |
| Server | Express 4 + TypeScript (run with `tsx`) |
| Audio input conversion | bundled `ffmpeg-static` (webm/opus → 16 kHz mono PCM WAV) |
| STT | Gemini → `gemini-3.5-transcribe` |
| Chat / Vision | Gemini → `gemini-2.5-flash` (falls back to `gemini-3.5-flash-lite` if unavailable) |
| Voice output | Backend `google-tts-api` → MP3 via `POST /api/speak`; browser `SpeechSynthesis` fallback |

---

## 3. Directory layout

```
bestie/
  package.json            scripts: dev, build, start, typecheck
  vite.config.ts          client root + /api proxy
  tsconfig.json
  ARCHITECTURE.md         this document
  shared/types.ts
  client/
    index.html
    public/avatars/*.svg   suprabha, santanu, manindra, tutor
    src/
      main.tsx  App.tsx  api.ts  session.ts  styles.css
      pages/Home.tsx        persona picker
      pages/Chat.tsx        conversation UI, 4-mode toggle, audio playback
      pages/Admin.tsx       secret /admin panel
      components/LockScreen.tsx  access code + UPI + optional own key
      components/Recorder.tsx    MediaRecorder wrapper
  server/
    src/
      index.ts            Express app, static, SPA fallback, Render PORT
      routes/api.ts       public, admin, /personas, /greeting, /speak, /turn
      lib/gemini.ts       chat/vision + STT calls via Gemini API
      lib/stt.ts          multilingual (Banglish/Hinglish) transcription
      lib/chat.ts         persona prompt + vision messages
      lib/tts.ts          google-tts-api synthesis + script segmentation
      lib/store.ts        JSON-backed price, UPI and access codes
      data/personas.ts    the 4 persona definitions
  data/store.json         generated config + codes (gitignored)
  render.yaml             single-service Render deploy
```

---

## 4. System overview

```
                      +-----------------------------------+
                      |              Browser              |
                      |  React (Vite)                     |
                      |  Home -> Chat                     |
                      |  MediaRecorder | canvas downscale |
                      |  <audio> MP3 | history[]            |
                      +----------------+------------------+
                                       | HTTP (JSON / multipart)
                      +----------------v------------------+
                      |          Express server           |
                      |  /api/personas /greeting          |
                      |  /api/speak /api/turn             |
                      |  static client/dist               |
                      +----+-------------+-----------+----+
                           |             |           |
                     ffmpeg|     chat/vision|     Google TTS
                    (wav)  v             v           v
                      +-----------+  +----------+  +------------+
                      | Gemini    |  | Gemini   |  | free MP3   |
                      | STT       |  | chat/vision| | voices     |
                      +-----------+  +----------+  +------------+
```

Every turn is **stateless on the server**: the client owns the conversation
history and sends it back with each request.

---

## 5. Personas (`server/src/data/personas.ts`)

```ts
type Persona = {
  id: string;            // girlfriend | boyfriend | bestfriend | tutor
  name: string;          // Suprabha | Santanu | Manindra | AI Tutor
  role: string;
  tagline: string;
  avatar: string;        // /avatars/<name>.svg
  accentColor: string;   // UI accent
  greeting: {
    bengali: string;
    banglish: string;
    english: string;
    hindi: string;
  };
  personality: string;   // persona system prompt fragment
};
```

| Persona | Role | Avatar |
|---|---|---|
| Suprabha | Girlfriend | `/avatars/suprabha.svg` |
| Santanu | Boyfriend | `/avatars/santanu.svg` |
| Manindra | Best Friend | `/avatars/manindra.svg` |
| AI Tutor | Tutor | `/avatars/tutor.svg` |

The system prompt is assembled per turn from:
`persona.personality` + (tutor rules or shared short-reply rules) + mode rules.
For **Banglish**, the mode rule is placed **first** because it is the critical
rule: reply in the language opposite to the user's language.

---

## 6. Data model (`shared/types.ts`)

```ts
type LanguageMode = 'bengali' | 'banglish' | 'english' | 'hindi';

type PersonaCard = {
  id: string; name: string; role: string;
  tagline: string; avatar: string; accentColor: string;
};

type ChatMessage = {
  role: 'user' | 'assistant';
  content: string;
  imageDataUrl?: string;   // user messages may carry one image
};

type TurnResponse = {
  transcript: string;      // what the user said (or the caption)
  reply: string;           // sent to /api/speak by the client
};

type GreetingResponse = { text: string };
```

---

## 7. Server

### 7.1 App bootstrap (`server/src/index.ts`)

- Loads this app's **`.env`** via a file-relative path (runs from anywhere).
- `cors`, JSON body (1 MB), mounts `apiRouter` under `/api`.
- Serves `client/dist` + SPA fallback when built.
- Listens on `BESTIE_PORT` (default `3100`).

### 7.2 Routes (`routes/api.ts`)

| Method | Path | Input | Output |
|---|---|---|---|
| GET | `/api/public/config` | — | `PublicConfig` |
| POST | `/api/public/verify` | JSON `{ code }` | `{ ok, code }` |
| GET | `/api/admin/config` | `x-admin-password` | `PublicConfig` |
| PUT | `/api/admin/config` | password + `{ price, upiId }` | `PublicConfig` |
| GET | `/api/admin/codes` | `x-admin-password` | `AccessCode[]` |
| POST | `/api/admin/codes` | password + `{ validity, paid }` | `AccessCode` |
| POST | `/api/admin/codes/:id/block` | `x-admin-password` | `AccessCode` |
| POST | `/api/admin/codes/:id/unblock` | `x-admin-password` | `AccessCode` |
| DELETE | `/api/admin/codes/:id` | `x-admin-password` | `{ ok }` |
| GET | `/api/personas` | `x-access-code` | `PersonaCard[]` |
| GET | `/api/greeting` | code + `?persona=&mode=` | `GreetingResponse` |
| POST | `/api/speak` | code + JSON `{ text, mode }` | `audio/mpeg` MP3 |
| POST | `/api/turn` | code + multipart | `TurnResponse` |

**`/api/greeting`** returns the persona's greeting text for the selected mode.

**`/api/speak`** calls `synthesize(text, mode)` and streams MP3 bytes. Results are
cached in memory by `mode:text`. Errors: `400` nothing to speak, `500` upstream
failure (the client then falls back to browser speech).

**`/api/turn`** (multipart fields):
- `persona` (required), `mode` (`bengali` | `banglish` | `english` | `hindi`; default `bengali`)
- `history` (JSON string of prior `ChatMessage[]`)
- `text` (optional caption/typed text)
- `imageDataUrl` (optional `data:image/...` base64)
- `audio` (optional recorded clip)

`multer` memory storage: 25 MB file, 12 MB field. Errors: `400` nothing to
respond to, `404` unknown persona, `500` upstream failure.

### 7.3 Turn pipeline

```
audio? ──ffmpeg──> wav 16k mono ──Gemini STT──> transcript
                                                       │
history[] + transcript/caption + optional image ─────┤
                                                       v
                                     Gemini vision chat (persona + mode rules)
                                                       │  reply text
                                                       v
                              { transcript, reply } ──> POST /api/speak ──> <audio>
```

Steps in `routes/api.ts`:
1. Resolve persona; sanitize `history` (roles, string content, valid image URLs).
2. If `audio` present → `toWav()` (ffmpeg) → `transcribe()` → override `userText`.
3. Require text OR image.
4. `generateReply()` → reply text.
5. Respond with `{ transcript, reply }`.
6. Client sends the reply text to `/api/speak` and plays the returned MP3.

### 7.4 STT (`lib/stt.ts`)

Gemini audio understanding with an `inline_data` part (base64 WAV).
The prompt forces **Roman-script** transcription of code-mixed speech
(Bengali → Banglish, Hindi → Hinglish), never Bengali or Devanagari script, so
the chat layer can detect and understand any of the supported inputs.

### 7.5 Chat / vision (`lib/chat.ts`)

- System prompt = `persona.personality` + shared/tutor rules + mode rules.
- Exact mode rules:
  - Bengali: pure Bengali script only.
  - Banglish: opposite-language reply; Bengali/Banglish input → English, English input → Bengali script.
  - English: English only.
  - Hindi: Devanagari Hindi only.
- History is trimmed to the last 12 messages; assistant roles map to Gemini's `model`.
- Each message is a `Content` with `parts`: text, plus `inline_data` for images.
- Historical user messages that carried an image are re-sent with their image, so
  the model keeps seeing it on later turns.
- Call params: `temperature 0.8`, `maxOutputTokens 800`.

### 7.6 Voice output (`lib/tts.ts` + `client/src/pages/Chat.tsx`)

`google-tts-api` provides free MP3 audio from Google Translate TTS:
- Bengali mode → `lang: 'bn'`
- English mode → `lang: 'en'`
- Hindi mode → `lang: 'hi'`
- Banglish mode → text is split into script runs; Bengali-script runs use `bn`,
  Latin/English runs use `en`, and Devanagari runs use `hi`. The MP3 buffers are
  concatenated in order, so English parts are spoken with an English voice and
  Bengali parts with a Bengali voice.

Long text is handled by `getAllAudioBase64`, which chunks at 200 characters.
The client creates an object URL from the MP3 blob and plays it with
`HTMLAudioElement`. If the backend is unavailable or autoplay is blocked, it
falls back to browser `SpeechSynthesis` and shows a "Tap to hear {name}" button.

---

## 8. Multilingual handling

| Mode | STT input | LLM reply rule | TTS voice |
|---|---|---|---|
| Bengali | Bengali/Banglish understood | Pure Bengali script only | `bn` |
| Banglish | Bengali/Banglish or English understood | Opposite language: Bengali→English, English→Bengali script | script-based `bn`/`en` segmentation |
| English | Any supported input understood | English only | `en` |
| Hindi | Hindi/Hinglish understood | Devanagari Hindi only | `hi` |

---

## 9. Image handling (vision)

1. **Client**: file picker or clipboard paste (Ctrl+V) → `createImageBitmap` →
   draw onto white canvas (max 2048px, JPEG q0.85) → `data:image/jpeg;base64,...`.
2. The picture is staged with a preview; the learner then asks by text or voice.
   It is sent in `/api/turn` as `imageDataUrl` together with that question.
3. Added to client `history` on that user message.
4. On later turns the whole history (including the image) is re-sent, so the model
   still "sees" the image. This works because chat APIs are stateless.
5. Cost note: image tokens are billed each turn it remains in the history; history
   trimming (last 12 messages) bounds this.

---

## 10. Client

### 10.1 Routing
`App.tsx` sends `/admin` to the admin panel. Otherwise it fetches public config,
verifies any saved access code, shows `LockScreen` until unlocked, then fetches
`/api/personas` and holds `selected` persona: `Home` when none, `Chat` otherwise.

### 10.2 Home (`pages/Home.tsx`)
Persona cards: avatar, name, role, tagline, accent color. Click → Chat.

### 10.3 Chat (`pages/Chat.tsx`)
State: `mode`, `history[]`, `greetingText`, `busy`, `error`, `needsTap`,
`question`, `pendingImage`, plus refs for the last spoken text, current audio
element/object URL and a speech token to avoid stale playback.

- **On mount / new chat**: `GET /api/greeting` → `POST /api/speak` → play MP3;
  if blocked, show a "Tap to hear {name}" button.
- **Talk**: `Recorder` (MediaRecorder) → `POST /api/turn` with audio (plus staged
  picture/text, if any) → append messages → speak reply via `/api/speak`.
- **Ask by text**: input + Enter/Send → `POST /api/turn` with `text`.
- **Add picture**: file picker or Ctrl+V → staged preview → sent with the next
  voice or text question. Works for diagrams, maths problems and textbook pages.
- **Language toggle**: `Bengali | Banglish | English | Hindi` for all personas,
  including AI Tutor. Changing it reloads the greeting in the new mode.
- **New chat**: clears history, re-fetches greeting.
- Renders bubbles (assistant left, user right, with image thumbnail), a typing
  indicator, and an "AI companion" disclaimer.

### 10.4 Recorder (`components/Recorder.tsx`)
`getUserMedia` → `MediaRecorder`; on stop, emits a `Blob`. Mic errors surfaced
inline.

### 10.5 API client (`client/src/api.ts`)
`fetchPersonas()`, `fetchGreeting(persona, mode)`, `fetchSpeech(text, mode)`,
`submitTurn(params)`.

---

## 11. Configuration (`bestie/.env`)

```
GEMINI_API_KEY=                # required
CHAT_MODEL=gemini-2.5-flash    # falls back to gemini-3.5-flash-lite on 404
STT_MODEL=gemini-3.5-transcribe
BESTIE_PORT=3100
# PORT=10000                    # used only when RENDER is set by Render.com
BESTIE_ADMIN_PASSWORD=santanuadmin
BESTIE_UPI_ID=your-upi-id@upi
# BESTIE_DATA_FILE=/path/to/store.json
```

Copy `.env.example` to `.env`; `.env` is gitignored and never uploaded.
Smart AI Tutor needs no Gemini TTS env vars; `google-tts-api` is free and needs no key.

---

## 12. Build & run

```bash
# from bestie/
npm install
npm run dev      # server :3100 + Vite :5180 (proxy /api)
npm run build    # client/dist
npm start        # API + built client on :3100
npm run typecheck
```

Ports in dev: server `3100`, client `5180`.

---

## 13. Design decisions & trade-offs

| Decision | Rationale |
|---|---|
| Stateless conversations; client owns history | Simple, no DB; supports images by resending history |
| JSON file for commercial config/codes | Zero-setup persistence without a database |
| Four exact language modes | Matches the requested Bengali/Banglish/English/Hindi workflows |
| Backend `google-tts-api` instead of Gemini TTS | Free, clear Bengali/Hindi/English voices; avoids TTS quota errors |
| Script segmentation for Banglish TTS | English parts use an English voice, Bengali parts a Bengali voice |
| Browser SpeechSynthesis fallback | Keeps audio working if the free endpoint is temporarily unavailable |
| `gemini-2.5-flash` chat/vision with flash-lite fallback | Honours requested model; fallback where 2.5 flash is unavailable |
| Short replies enforced by prompt | Better pacing when spoken aloud |
| Client-side image downscale | Keeps payload/token cost small without server image tooling |

---

## 14. Error handling & edge cases

- No text and no image → `400`.
- ffmpeg-static binary missing → `500` "Audio conversion failed: ..." (reinstall dependencies).
- Unknown persona → `404`.
- Missing/invalid/blocked/expired access code → `401`.
- Wrong admin password → `401`.
- `gemini-2.5-flash` unavailable → automatic retry with `gemini-3.5-flash-lite`.
- Google TTS failure → client falls back to browser `SpeechSynthesis`.
- Autoplay blocked → `needsTap` prompt to replay manually.
- Very long conversations → history trimmed to last 12 messages.

---

## 15. Security, privacy & safety

- `GEMINI_API_KEY` only in the gitignored `bestie/.env` (or sent per request by the user).
- Audio transiently written to `.tmp/` and deleted after conversion.
- Chat history is session-only; only commercial config and access codes are persisted in `data/store.json`.
- Prompts keep replies safe (no explicit content), forbid revealing "AI model",
  and the UI shows an "AI companion — not a real person" disclaimer.
- Image payloads are sent inline to Gemini and are not stored server-side.
- TTS text is sent to Google Translate's free TTS endpoint; no API key is used.
- Access codes and optional user Gemini keys are kept in `sessionStorage`; user
  keys are sent per request and never written to the JSON store or logs.

---

## 16. Lock screen & access codes

- Public `GET /api/public/config` returns price, UPI ID and display label.
- `POST /api/public/verify` checks an access code, records `lastUsedAt`, and
  rejects blocked or expired codes.
- All other API routes are behind `requireAccess`, which reads `x-access-code`
  on every request. The code lives in `sessionStorage`, not local storage.
- The optional "Use my own Gemini API Key" field stores the key in
  `sessionStorage` and sends it as `x-user-gemini-key`; `gemini.ts` uses that
  override instead of the shared `GEMINI_API_KEY` for chat/vision and STT.
- Codes never authorize admin routes, and admin routes never use access codes.

---

## 17. Admin panel & JSON store

- `/admin` renders a React admin page; all `/api/admin/*` calls require
  `x-admin-password` (`BESTIE_ADMIN_PASSWORD`, default `santanuadmin`).
- Admin can update displayed price (0 → `FREE`) and UPI ID, generate 1-day,
  7-day, 30-day or lifetime codes marked Free/Paid, list codes, block/unblock
  and delete them.
- State lives in `bestie/data/store.json` (`BESTIE_DATA_FILE` override). Reads
  are atomic via rename; writes are serialized through a promise queue.
- The file is gitignored. On Render free tier it is not durable across
  redeploys; mount a disk and point `BESTIE_DATA_FILE` at it for persistence.

---

## 18. Production on Render

- `render.yaml` builds with `npm install && npm run build` and starts with
  `npm start`.
- Express uses Render's `PORT` only when `RENDER` is set; locally it keeps
  `BESTIE_PORT`/`3100` so the shared `PORT=3000` from `english-teacher` cannot
  collide. It serves `client/dist` and falls back to `index.html` for `/admin`
  and other client routes — one port, one service.
- `GEMINI_API_KEY` is injected as a secret env var in Render.

---

## 19. Limitations / future work

- Conversation does not survive a page refresh (session-only).
- One image per user message; no multi-image threads.
- Google TTS quality depends on the free endpoint's availability and network access.
- TTS audio is cached in memory (max 100 entries) and resets on restart.
- SpeechSynthesis fallback quality depends on OS/browser voices.
- Personas/avatars are static config + placeholder SVGs.
- No moderation layer beyond prompt instructions (could add a content filter).
