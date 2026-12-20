import { useState, type FormEvent } from 'react';
import type { PublicConfig } from '../../../shared/types';
import { getUserKey, setAccessCode, setUserKey } from '../session';
import { submitFreeAccess, submitUtrNumber, verifyAccess } from '../api';

function validityLabel(v?: string): string {
  if (v === '1d') return '1 Day Full Access';
  if (v === '7d') return '7 Days Full Access';
  if (v === '30d') return '30 Days Full Access';
  if (v === 'lifetime') return 'Lifetime Full Access';
  return '7 Days Full Access';
}

export default function LockScreen({
  config,
  onUnlocked,
}: {
  config: PublicConfig | null;
  onUnlocked: () => void;
}) {
  const [utr, setUtr] = useState('');
  const [code, setCode] = useState('');
  const [showVip, setShowVip] = useState(false);
  const [userKey, setUserKeyInput] = useState(getUserKey);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isFree = config ? config.price === 0 : true;
  const price = config ? config.price : 0;
  const upiId = config ? config.upiId : 'santanubarik@ybl';
  const upiPayLink = `upi://pay?pa=${encodeURIComponent(upiId)}&am=${price}&pn=BestieAI&cu=INR`;

  async function handleFreeAccess() {
    if (busy) return;
    setBusy(true);
    setError(null);
    setUserKey(userKey);
    try {
      const res = await submitFreeAccess();
      setAccessCode(res.code);
      onUnlocked();
    } catch (e: any) {
      setError(e?.message || 'Could not start free access');
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlockUtr(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    if (!/^\d{12}$/.test(utr.trim())) {
      setError('Please enter a valid 12-digit UPI Ref / UTR Number.');
      return;
    }
    setBusy(true);
    setError(null);
    setUserKey(userKey);
    try {
      const res = await submitUtrNumber(utr);
      setAccessCode(res.code);
      onUnlocked();
    } catch (e: any) {
      setError(e?.message || 'Could not verify UTR number');
    } finally {
      setBusy(false);
    }
  }

  async function handleUnlockVip(event: FormEvent) {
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
      setError(e?.message || 'Could not verify access code');
    } finally {
      setBusy(false);
    }
  }

  return (
    <main className="page lock">
      <section className="lock-card">
        <h1>Smart AI Tutor &amp; Companions</h1>
        <p className="muted">Unlock unlimited AI voice conversations, picture chats &amp; step-by-step tutoring.</p>

        {config && (
          <div className="plan-card">
            <div className="plan-header">
              <span className="plan-badge">Subscription Plan</span>
              <strong className="plan-price">{config.priceLabel}</strong>
            </div>
            <p className="plan-validity">⏱ {validityLabel(config.validity)}</p>
            <ul className="plan-benefits">
              <li>✨ Unlimited voice chats in Bengali, Banglish, English &amp; Hindi</li>
              <li>📸 Instant picture &amp; math diagram solving</li>
              <li>⚡ Fast AI Tutor with Short/Detailed toggle</li>
            </ul>

            {isFree ? (
              <button className="btn primary full-btn" onClick={handleFreeAccess} disabled={busy}>
                {busy ? 'Opening…' : '🚀 Start Free Access Now'}
              </button>
            ) : (
              <div className="paid-section">
                <div className="upi-box">
                  <span>Pay exactly <strong>₹{config.price}</strong> via any UPI App</span>
                  <div className="upi-actions">
                    <a className="btn primary upi-pay-btn" href={upiPayLink}>
                      Pay via UPI App
                    </a>
                    <button
                      className="btn secondary"
                      type="button"
                      onClick={() => void navigator.clipboard?.writeText(upiId)}
                    >
                      Copy UPI ID ({upiId})
                    </button>
                  </div>
                </div>

                <form onSubmit={handleUnlockUtr} className="utr-form">
                  <label htmlFor="utr-input">Enter 12-Digit UPI Ref / UTR Number after payment:</label>
                  <input
                    id="utr-input"
                    value={utr}
                    onChange={(e) => setUtr(e.target.value.replace(/\D/g, '').slice(0, 12))}
                    placeholder="e.g. 432109876543"
                    maxLength={12}
                    required
                  />
                  <button className="btn primary full-btn" type="submit" disabled={busy || utr.length !== 12}>
                    {busy ? 'Verifying UTR…' : 'Unlock Direct Access'}
                  </button>
                </form>
              </div>
            )}
          </div>
        )}

        <div className="vip-toggle-wrap">
          <button
            type="button"
            className="text-btn"
            onClick={() => setShowVip(!showVip)}
          >
            {showVip ? 'Hide VIP Access Code' : 'Have a VIP Access Code?'}
          </button>
        </div>

        {showVip && (
          <form onSubmit={handleUnlockVip} className="lock-form vip-form">
            <label htmlFor="access-code">VIP Access Code</label>
            <input
              id="access-code"
              value={code}
              onChange={(e) => setCode(e.target.value.toUpperCase())}
              placeholder="XXXX-XXXX"
              autoComplete="off"
              autoCapitalize="characters"
              required
            />
            <button className="btn secondary full-btn" type="submit" disabled={busy || !code}>
              {busy ? 'Checking…' : 'Unlock with Code'}
            </button>
          </form>
        )}

        <div className="api-key-wrap" style={{ marginTop: '16px' }}>
          <label htmlFor="own-key" className="own-key-label">
            Use my own Gemini API Key <span>(optional)</span>
          </label>
          <input
            id="own-key"
            type="password"
            value={userKey}
            onChange={(e) => setUserKeyInput(e.target.value)}
            placeholder="Leave blank to use shared key"
            autoComplete="off"
          />
        </div>

        {error && <p className="error" style={{ marginTop: '12px' }}>{error}</p>}
      </section>
    </main>
  );
}
