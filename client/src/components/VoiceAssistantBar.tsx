import { useEffect, useRef, useState } from 'react';
import type { LanguageMode } from '../../../shared/types';

export type VoiceAssistantBarProps = {
  mode: LanguageMode;
  onSend: (text: string) => Promise<string | void>;
  disabled?: boolean;
};

export default function VoiceAssistantBar({ mode, onSend, disabled }: VoiceAssistantBarProps) {
  const [listening, setListening] = useState(false);
  const [speaking, setSpeaking] = useState(false);
  const [transcript, setTranscript] = useState('');
  const [interim, setInterim] = useState('');
  const [status, setStatus] = useState<string>('Tap Mic to speak (Bengali / English / Hindi)');

  const recognitionRef = useRef<any>(null);
  const silenceTimerRef = useRef<any>(null);
  const fullTranscriptRef = useRef('');

  function getSpeechLang(m: LanguageMode): string {
    if (m === 'english') return 'en-IN';
    if (m === 'hindi') return 'hi-IN';
    return 'bn-IN';
  }

  function speakText(text: string) {
    if (!('speechSynthesis' in window)) return;
    const synth = window.speechSynthesis;
    synth.cancel();

    const clean = text.replace(/[*#_`]/g, '').trim();
    if (!clean) return;

    // Split into sentence chunks so speech starts immediately
    const sentences = clean.match(/[^.!?।\n]+[.!?।\n]*/g) || [clean];
    let index = 0;

    setSpeaking(true);

    function speakNext() {
      if (index >= sentences.length) {
        setSpeaking(false);
        return;
      }
      const sentence = sentences[index++].trim();
      if (!sentence) {
        speakNext();
        return;
      }

      const utterance = new SpeechSynthesisUtterance(sentence);
      const targetLang = getSpeechLang(mode);
      const voices = synth.getVoices();
      
      const bestVoice =
        voices.find((v) => v.lang.toLowerCase() === targetLang.toLowerCase()) ||
        voices.find((v) => v.lang.toLowerCase().startsWith(targetLang.split('-')[0])) ||
        voices.find((v) => v.lang.toLowerCase().includes('bn') || v.lang.toLowerCase().includes('hi') || v.lang.toLowerCase().includes('en'));

      if (bestVoice) utterance.voice = bestVoice;
      utterance.lang = targetLang;
      utterance.rate = 1.0;
      utterance.pitch = 1.0;

      utterance.onend = () => {
        speakNext();
      };
      utterance.onerror = () => {
        speakNext();
      };

      synth.speak(utterance);
    }

    speakNext();
  }

  function stopSpeaking() {
    if ('speechSynthesis' in window) {
      window.speechSynthesis.cancel();
    }
    setSpeaking(false);
  }

  async function finalizeAndSend(textToSend: string) {
    if (!textToSend.trim() || disabled) return;
    stopListening();
    setStatus('Thinking…');
    try {
      const reply = await onSend(textToSend);
      if (typeof reply === 'string' && reply.trim()) {
        setStatus('Speaking…');
        speakText(reply);
      } else {
        setStatus('Ready');
      }
    } catch (err: any) {
      setStatus('Error: ' + (err?.message || 'Failed'));
    } finally {
      fullTranscriptRef.current = '';
      setTranscript('');
      setInterim('');
    }
  }

  function startListening() {
    stopSpeaking();
    const SpeechRecognition = (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition;
    if (!SpeechRecognition) {
      setStatus('Speech recognition not supported in this browser.');
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.lang = getSpeechLang(mode);
      recognition.continuous = true;
      recognition.interimResults = true;

      recognition.onstart = () => {
        setListening(true);
        setStatus('Listening… (Speak now)');
      };

      recognition.onresult = (e: any) => {
        let currentInterim = '';
        let currentFinal = '';

        for (let i = e.resultIndex; i < e.results.length; ++i) {
          const part = e.results[i][0].transcript;
          if (e.results[i].isFinal) {
            currentFinal += part + ' ';
          } else {
            currentInterim += part;
          }
        }

        if (currentFinal) {
          fullTranscriptRef.current += currentFinal;
          setTranscript(fullTranscriptRef.current);
        }
        setInterim(currentInterim);

        // Reset ~1300ms silence timer on any speech activity
        if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
        silenceTimerRef.current = setTimeout(() => {
          const combined = (fullTranscriptRef.current + ' ' + currentInterim).trim();
          if (combined) {
            void finalizeAndSend(combined);
          }
        }, 1300);
      };

      recognition.onerror = (e: any) => {
        console.warn('Speech recognition error:', e?.error);
      };

      recognition.onend = () => {
        setListening(false);
        if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
      };

      recognition.start();
      recognitionRef.current = recognition;
    } catch (e: any) {
      setStatus('Mic error: ' + (e?.message || e));
      setListening(false);
    }
  }

  function stopListening() {
    if (silenceTimerRef.current) clearTimeout(silenceTimerRef.current);
    try {
      if (recognitionRef.current) {
        recognitionRef.current.stop();
        recognitionRef.current = null;
      }
    } catch {
      /* ignore */
    }
    setListening(false);
  }

  function handleDoneNow() {
    const combined = (fullTranscriptRef.current + ' ' + interim).trim();
    if (combined) {
      void finalizeAndSend(combined);
    } else {
      stopListening();
      setStatus('Ready');
    }
  }

  useEffect(() => {
    return () => {
      stopListening();
      stopSpeaking();
    };
  }, []);

  return (
    <div className="voice-assistant-bar">
      <div className="voice-bar-status">
        <span className={`status-dot ${listening ? 'listening' : speaking ? 'speaking' : ''}`} />
        <span>{status}</span>
      </div>

      {(transcript || interim) && (
        <div className="voice-transcript-preview">
          <strong>You:</strong> {transcript} <span className="interim">{interim}</span>
        </div>
      )}

      <div className="voice-bar-actions">
        {!listening ? (
          <button className="btn primary voice-mic-btn" onClick={startListening} disabled={disabled || speaking}>
            🎙️ Start Voice Chat
          </button>
        ) : (
          <div className="listening-controls">
            <button className="btn stop voice-stop-btn" onClick={stopListening}>
              ⏹ Stop Listening
            </button>
            <button className="btn primary voice-send-now-btn" onClick={handleDoneNow}>
              ✅ Done / Send Now
            </button>
          </div>
        )}

        {speaking && (
          <button className="btn secondary voice-mute-btn" onClick={stopSpeaking}>
            🔇 Stop Speaking
          </button>
        )}
      </div>
    </div>
  );
}
