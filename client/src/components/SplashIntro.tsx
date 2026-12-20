import { useEffect } from 'react';

export default function SplashIntro({ onFinish }: { onFinish: () => void }) {
  useEffect(() => {
    const timer = setTimeout(() => {
      onFinish();
    }, 3800);
    return () => clearTimeout(timer);
  }, [onFinish]);

  return (
    <div className="splash-overlay">
      <div className="splash-card">
        <div className="splash-badge">ExamMaster AI</div>
        <h1>Your Fast &amp; Natural AI Tutor</h1>
        <p>100% Free Voice Conversations, Step-by-Step Maths &amp; NCERT Guidance.</p>

        <div className="voice-wave-preview">
          <div className="wave-bar" />
          <div className="wave-bar" />
          <div className="wave-bar" />
          <div className="wave-bar" />
          <div className="wave-bar" />
        </div>
        <span className="splash-hint">🎙️ Voice assistant is ready to speak and guide...</span>

        <div className="splash-actions">
          <button className="btn primary splash-skip-btn" onClick={onFinish}>
            Skip Intro →
          </button>
        </div>
      </div>
    </div>
  );
}
