import { useState } from 'react';
import type { LanguageMode } from '../../../shared/types';

export default function Recorder({
  disabled,
  mode,
  onTranscript,
}: {
  disabled?: boolean;
  mode: LanguageMode;
  onTranscript: (text: string) => void;
}) {
  const [recording, setRecording] = useState(false);
  const [err, setErr] = useState<string | null>(null);

  function getSpeechLang(m: LanguageMode): string {
    if (m === 'english') return 'en-US';
    if (m === 'hindi') return 'hi-IN';
    return 'bn-IN';
  }

  function start() {
    setErr(null);
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setErr('Speech recognition not supported in this browser. Please use Chrome or Edge.');
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = getSpeechLang(mode);
      recognition.continuous = false;
      recognition.interimResults = false;

      recognition.onstart = () => {
        setRecording(true);
      };

      recognition.onresult = (e: any) => {
        const text = e.results[0]?.[0]?.transcript;
        if (text) {
          onTranscript(text);
        }
      };

      recognition.onerror = (e: any) => {
        setErr('Voice recognition error: ' + (e?.error || e?.message || 'unknown'));
        setRecording(false);
      };

      recognition.onend = () => {
        setRecording(false);
      };

      recognition.start();
      (window as any).__activeRecognition = recognition;
    } catch (e: any) {
      setErr('Microphone access failed: ' + (e?.message || e));
      setRecording(false);
    }
  }

  function stop() {
    try {
      const active = (window as any).__activeRecognition;
      if (active) {
        active.stop();
      }
    } catch {
      /* ignore */
    }
    setRecording(false);
  }

  return (
    <div className="recorder">
      {!recording ? (
        <button className="btn talk" onClick={start} disabled={disabled}>
          Talk
        </button>
      ) : (
        <button className="btn stop" onClick={stop}>
          Stop &amp; send
        </button>
      )}
      {err && <p className="error small">{err}</p>}
    </div>
  );
}
