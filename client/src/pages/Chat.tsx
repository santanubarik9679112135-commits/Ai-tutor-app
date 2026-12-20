import { useEffect, useRef, useState, type ChangeEvent } from 'react';
import type { ChatMessage, LanguageMode, PersonaCard } from '../../../shared/types';
import { fetchGreeting, fetchSpeech, submitTurn } from '../api';
import Recorder from '../components/Recorder';
import VoiceAssistantBar from '../components/VoiceAssistantBar';

const LANGUAGES: { mode: LanguageMode; label: string }[] = [
  { mode: 'bengali', label: 'Bengali' },
  { mode: 'banglish', label: 'Banglish' },
  { mode: 'english', label: 'English' },
  { mode: 'hindi', label: 'Hindi' },
];

const SPEECH_LANGS: Record<LanguageMode, string[]> = {
  bengali: ['bn-IN', 'bn-BD', 'bn'],
  banglish: ['bn-IN', 'en-IN'],
  english: ['en-IN', 'en-US', 'en-GB', 'en'],
  hindi: ['hi-IN', 'hi'],
};

function speechLangFor(text: string, mode: LanguageMode): string {
  if (mode === 'banglish') {
    if (/[\u0980-\u09ff]/.test(text)) return 'bn-IN';
    if (/[\u0900-\u097f]/.test(text)) return 'hi-IN';
    return 'en-IN';
  }
  return SPEECH_LANGS[mode][0];
}

async function fileToDataUrl(file: Blob, max = 2048): Promise<string> {
  const bitmap = await createImageBitmap(file);
  const scale = Math.min(1, max / Math.max(bitmap.width, bitmap.height));
  const w = Math.max(1, Math.round(bitmap.width * scale));
  const h = Math.max(1, Math.round(bitmap.height * scale));
  const canvas = document.createElement('canvas');
  canvas.width = w;
  canvas.height = h;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas not supported');
  ctx.fillStyle = '#fff';
  ctx.fillRect(0, 0, w, h);
  ctx.drawImage(bitmap, 0, 0, w, h);
  bitmap.close?.();
  return canvas.toDataURL('image/jpeg', 0.85);
}

export default function Chat({ persona, onBack }: { persona: PersonaCard; onBack: () => void }) {
  const [mode, setMode] = useState<LanguageMode>('bengali');
  const [history, setHistory] = useState<ChatMessage[]>([]);
  const [greetingText, setGreetingText] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [needsTap, setNeedsTap] = useState(false);
  const [question, setQuestion] = useState('');
  const [pendingImage, setPendingImage] = useState<string | null>(null);
  const [responseLength, setResponseLength] = useState<'short' | 'detailed'>('short');

  const fileRef = useRef<HTMLInputElement | null>(null);
  const endRef = useRef<HTMLDivElement | null>(null);
  const lastSpoken = useRef<{ text: string; mode: LanguageMode } | null>(null);
  const audioRef = useRef<HTMLAudioElement | null>(null);
  const audioUrlRef = useRef<string | null>(null);
  const speechToken = useRef(0);

  function stopSpeech() {
    speechToken.current += 1;
    if ('speechSynthesis' in window) window.speechSynthesis.cancel();
    if (audioRef.current) {
      audioRef.current.pause();
      audioRef.current.currentTime = 0;
      audioRef.current.src = '';
      audioRef.current = null;
    }
    if (audioUrlRef.current) {
      URL.revokeObjectURL(audioUrlRef.current);
      audioUrlRef.current = null;
    }
    try {
      const active = (window as any).__activeRecognition;
      if (active) active.stop();
    } catch {
      /* ignore */
    }
  }

  function browserSpeak(text: string, modeToUse: LanguageMode, token: number) {
    if (!('speechSynthesis' in window)) {
      setNeedsTap(true);
      return;
    }
    try {
      const synth = window.speechSynthesis;
      synth.cancel();
      const utterance = new SpeechSynthesisUtterance(text);
      const primary = speechLangFor(text, modeToUse);
      const baseLang = primary.split('-')[0];
      const voices = synth.getVoices();
      const wanted = SPEECH_LANGS[modeToUse];
      const exact = wanted.map((lang) => voices.find((v) => v.lang.toLowerCase() === lang.toLowerCase())).find(Boolean);
      const base = exact ?? voices.find((v) => v.lang.toLowerCase().startsWith(baseLang));
      if (base) utterance.voice = base;
      utterance.lang = primary;
      utterance.rate = modeToUse === 'english' ? 1 : 0.95;
      utterance.pitch = 1;
      utterance.onstart = () => {
        if (token === speechToken.current) setNeedsTap(false);
      };
      utterance.onerror = () => {
        if (token === speechToken.current) setNeedsTap(true);
      };
      synth.speak(utterance);
    } catch {
      if (token === speechToken.current) setNeedsTap(true);
    }
  }

  function speak(text: string, modeToUse: LanguageMode) {
    if (!text) return;
    stopSpeech();
    const token = speechToken.current;
    lastSpoken.current = { text, mode: modeToUse };
    let fellBack = false;
    const fallback = () => {
      if (fellBack || token !== speechToken.current) return;
      fellBack = true;
      browserSpeak(text, modeToUse, token);
    };

    void (async () => {
      try {
        const blob = await fetchSpeech(text, modeToUse, persona.id);
        if (token !== speechToken.current) return;
        const url = URL.createObjectURL(blob);
        audioUrlRef.current = url;
        const audio = new Audio(url);
        audioRef.current = audio;
        audio.onplaying = () => {
          if (token === speechToken.current) setNeedsTap(false);
        };
        audio.onerror = fallback;
        await audio.play();
        if (token === speechToken.current) setNeedsTap(false);
      } catch {
        fallback();
      }
    })();
  }

  function replay() {
    if (!lastSpoken.current) return;
    setNeedsTap(false);
    speak(lastSpoken.current.text, lastSpoken.current.mode);
  }

  async function loadGreeting(modeToUse: LanguageMode) {
    try {
      setError(null);
      const g = await fetchGreeting(persona.id, modeToUse);
      setGreetingText(g.text);
      speak(g.text, modeToUse);
    } catch (e: any) {
      setError(e?.message || 'Could not load greeting');
    }
  }

  function changeMode(next: LanguageMode) {
    if (next === mode) return;
    stopSpeech();
    setMode(next);
    void loadGreeting(next);
  }

  useEffect(() => {
    stopSpeech();
    setHistory([]);
    setGreetingText(null);
    setError(null);
    setNeedsTap(false);
    setQuestion('');
    setPendingImage(null);
    setMode('bengali');
    void loadGreeting('bengali');
    return () => stopSpeech();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [persona.id]);

  useEffect(() => {
    endRef.current?.scrollIntoView({ behavior: 'smooth' });
  }, [history, greetingText, busy]);

  async function stageImage(file: Blob) {
    try {
      setPendingImage(await fileToDataUrl(file));
      setError(null);
    } catch (err: any) {
      setError(err?.message || 'Could not load the picture');
    }
  }

  useEffect(() => {
    function onPaste(e: ClipboardEvent) {
      if (busy) return;
      const items = e.clipboardData?.items;
      if (!items) return;
      const image = Array.from(items).find((item) => item.type.startsWith('image/'));
      const file = image?.getAsFile();
      if (!file) return;
      e.preventDefault();
      void stageImage(file);
    }
    window.addEventListener('paste', onPaste);
    return () => window.removeEventListener('paste', onPaste);
  }, [busy]);

  async function sendTurn(opts: { text?: string; imageDataUrl?: string }) {
    if (busy) return;
    stopSpeech();
    setBusy(true);
    setError(null);
    try {
      const res = await submitTurn({ persona: persona.id, mode, history, responseLength, ...opts });
      const userMsg: ChatMessage = {
        role: 'user',
        content: res.transcript || opts.text || '',
        ...(opts.imageDataUrl ? { imageDataUrl: opts.imageDataUrl } : {}),
      };
      const assistantMsg: ChatMessage = { role: 'assistant', content: res.reply };
      setHistory((prev) => [...prev, userMsg, assistantMsg]);
      setQuestion('');
      setPendingImage(null);
      speak(res.reply, mode);
    } catch (e: any) {
      setError(e?.message || 'Something went wrong');
    } finally {
      setBusy(false);
    }
  }

  async function handleVoiceSend(text: string): Promise<string> {
    stopSpeech();
    setBusy(true);
    setError(null);
    try {
      const res = await submitTurn({ persona: persona.id, mode, history, responseLength, text });
      const userMsg: ChatMessage = {
        role: 'user',
        content: res.transcript || text,
      };
      const assistantMsg: ChatMessage = { role: 'assistant', content: res.reply };
      setHistory((prev) => [...prev, userMsg, assistantMsg]);
      return res.reply;
    } catch (e: any) {
      setError(e?.message || 'Something went wrong');
      throw e;
    } finally {
      setBusy(false);
    }
  }

  function sendText() {
    const text = question.trim();
    if (!text && !pendingImage) return;
    const defaultPrompt = persona.id === 'tutor' ? 'Please explain this step by step.' : 'Check out this picture!';
    void sendTurn({ text: text || defaultPrompt, imageDataUrl: pendingImage || undefined });
  }

  function onTranscript(text: string) {
    if (!text.trim()) return;
    void sendTurn({
      text: text.trim() + (question.trim() ? ` ${question.trim()}` : ''),
      imageDataUrl: pendingImage || undefined,
    });
  }

  function onPickImage(e: ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void stageImage(file);
  }

  function startNewChat() {
    stopSpeech();
    setHistory([]);
    setGreetingText(null);
    setError(null);
    setNeedsTap(false);
    setQuestion('');
    setPendingImage(null);
    void loadGreeting(mode);
  }

  function handleBack() {
    stopSpeech();
    onBack();
  }

  return (
    <main className="page chat" style={{ ['--accent' as string]: persona.accentColor }}>
      <header className="chat-header">
        <button className="back" onClick={handleBack} aria-label="Back">
          ←
        </button>
        <img src={persona.avatar} alt={persona.name} className="chat-avatar" />
        <div className="chat-who">
          <strong>{persona.name}</strong>
          <span>{persona.role}</span>
        </div>
        <div className="mode-toggle" role="group" aria-label="Language">
          {LANGUAGES.map(({ mode: option, label }) => (
            <button key={option} className={mode === option ? 'active' : ''} onClick={() => changeMode(option)}>
              {label}
            </button>
          ))}
        </div>
        <button className="newchat" onClick={startNewChat}>
          New chat
        </button>
      </header>

      <section className="messages">
        {greetingText && (
          <div className="bubble assistant">
            <p>{greetingText}</p>
          </div>
        )}
        {history.map((m, i) => (
          <div key={i} className={`bubble ${m.role}`}>
            {m.imageDataUrl && <img src={m.imageDataUrl} alt="uploaded" className="bubble-image" />}
            {m.content && <p>{m.content}</p>}
          </div>
        ))}
        {busy && (
          <div className="bubble assistant typing">
            <p>…</p>
          </div>
        )}
        <div ref={endRef} />
      </section>

      {needsTap && lastSpoken.current && (
        <button className="tap-play" onClick={replay}>
          Tap to hear {persona.name}
        </button>
      )}
      {error && <p className="error">{error}</p>}

      <VoiceAssistantBar mode={mode} onSend={handleVoiceSend} disabled={busy} />

      <div className="length-toggle-bar" style={{ display: 'flex', justifyContent: 'center', marginBottom: '8px' }}>
        <div className="mode-toggle" role="group" aria-label="Response Length">
          <button
            className={responseLength === 'short' ? 'active' : ''}
            onClick={() => setResponseLength('short')}
          >
            ⚡ Short / Direct
          </button>
          <button
            className={responseLength === 'detailed' ? 'active' : ''}
            onClick={() => setResponseLength('detailed')}
          >
            📖 Detailed
          </button>
        </div>
      </div>

      <footer className="composer">
        <Recorder disabled={busy} mode={mode} onTranscript={onTranscript} />
        {pendingImage && (
          <div className="pending-image">
            <img src={pendingImage} alt="selected picture" />
            <button className="remove-image" onClick={() => setPendingImage(null)} aria-label="Remove picture">
              ×
            </button>
          </div>
        )}
        <input ref={fileRef} type="file" accept="image/*" hidden onChange={onPickImage} />
        <button className="btn secondary" onClick={() => fileRef.current?.click()} disabled={busy}>
          Add picture
        </button>
        <input
          className="text-input"
          value={question}
          onChange={(e) => setQuestion(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === 'Enter') {
              e.preventDefault();
              sendText();
            }
          }}
          placeholder="Ask by typing…"
          disabled={busy}
        />
        <button className="btn secondary" onClick={sendText} disabled={busy || (!question.trim() && !pendingImage)}>
          Send
        </button>
      </footer>
      <p className="hint">Tip: paste a picture with Ctrl+V, then ask by voice or text.</p>
      <p className="disclaimer">AI companion — not a real person. Chat resets on refresh.</p>
    </main>
  );
}
