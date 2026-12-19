import { useState, type FormEvent } from 'react';
import type { PublicConfig } from '../../../shared/types';
import { getUserKey, setAccessCode, setUserKey } from '../session';
import { verifyAccess } from '../api';

export default function LockScreen({
  config,
  onUnlocked,
}: {
  config: PublicConfig | null;
  onUnlocked: () => void;
}) {
  const [code, setCode] = useState('');
  const [userKey, setUserKeyInput] = useState(getUserKey);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function unlock(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setUserKey(userKey);
    try {
      const result = await verifyAccess(code);
      setAccessCode(result.code);
      onUnlocked();
    } catch (e: any) {
      setError(e?.message || 'Could not verify that code');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page lock">
      <section className="lock-card">
        <h1>Smart AI Tutor</h1>
        <p className="muted">Private access — enter your access code to continue.</p>

        <div className="price-box">
          <span className="price-label">Current price</span>
          <strong className="price-value">{config ? config.priceLabel : '…'}</strong>
          {config && config.price > 0 && (
            <span className="upi-line">
              Pay to <strong>{config.upiId}</strong>
            </span>
          )}
          {config && config.price === 0 && <span className="upi-line">No payment needed.</span>}
          {config && config.price > 0 && (
            <button
              className="copy-upi"
              type="button"
              onClick={() => void navigator.clipboard?.writeText(config.upiId)}
            >
              Copy UPI ID
            </button>
          )}
        </div>

        <form onSubmit={unlock} className="lock-form">
          <label htmlFor="access-code">Access Code</label>
          <input
            id="access-code"
            value={code}
            onChange={(e) => setCode(e.target.value.toUpperCase())}
            placeholder="XXXX-XXXX"
            autoComplete="off"
            autoCapitalize="characters"
            required
          />

          <label htmlFor="own-key" className="own-key-label">
            Use my own Gemini API Key <span>(optional)</span>
          </label>
          <input
            id="own-key"
            type="password"
            value={userKey}
            onChange={(e) => setUserKeyInput(e.target.value)}
            placeholder="Leave blank to use the shared free key"
            autoComplete="off"
          />
          <small className="muted">Your key stays in this browser tab and is sent only with your requests.</small>

          {error && <p className="error">{error}</p>}
          <button className="btn primary" type="submit" disabled={busy || !config}>
            {busy ? 'Checking…' : 'Enter app'}
          </button>
        </form>
      </section>
    </main>
  );
}
