import { useState, type FormEvent } from 'react';
import type { PublicConfig } from '../../../shared/types';
import { getUserKey, setAccessCode, setUserKey } from '../session';
import { submitFreeAccess, submitReferral, submitUtrNumber, verifyAccess } from '../api';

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
  const [name, setName] = useState('');
  const [contact, setContact] = useState('');
  const [referralCode, setReferralCode] = useState('');
  const [pendingNotice, setPendingNotice] = useState<string | null>(null);

  const [showUtr, setShowUtr] = useState(false);
  const [showVip, setShowVip] = useState(false);

  const [userKey, setUserKeyInput] = useState(getUserKey);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  const isFree = config ? config.price === 0 : true;
  const price = config ? config.price : 0;
  const upiId = config ? config.upiId : 'santanubarik@ybl';
  const upiPayLink = `upi://pay?pa=${encodeURIComponent(upiId)}&am=${price}&pn=ExamMasterAI&cu=INR`;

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

  async function handleReferralSubmit(event: FormEvent) {
    event.preventDefault();
    if (busy) return;
    setBusy(true);
    setError(null);
    setPendingNotice(null);
    setUserKey(userKey);
    try {
      const res = await submitReferral({ name, contact, referralCode });
      if (res.status === 'trial') {
        setAccessCode(res.code);
        onUnlocked();
      } else {
        setPendingNotice('🎉 Referral submitted successfully! First device gets an immediate 24-hour trial. Reshared or second devices remain Pending Admin Approval.');
      }
    } catch (e: any) {
      setError(e?.message || 'Could not submit referral');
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
        <h1>ExamMaster AI</h1>
        <p className="muted">Unlock unlimited AI voice conversations, picture chats &amp; step-by-step NCERT tutoring.</p>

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
                {/* Referral Access Flow */}
                <div className="referral-box" style={{ background: '#fff', padding: '12px', borderRadius: '10px', border: '1px solid #cbd5e1' }}>
                  <h3 style={{ margin: '0 0 6px', fontSize: '0.95rem' }}>Hybrid Referral Access</h3>
                  <p className="small muted" style={{ margin: '0 0 10px', fontSize: '0.8rem' }}>First device using a referral code gets an immediate 24h trial. Reshared devices require admin approval.</p>
                  <form onSubmit={handleReferralSubmit} className="referral-form" style={{ display: 'flex', flexDirection: 'column', gap: '8px' }}>
                    <input
                      value={name}
                      onChange={(e) => setName(e.target.value)}
                      placeholder="Your Full Name"
                      required
                    />
                    <input
                      value={contact}
                      onChange={(e) => setContact(e.target.value)}
                      placeholder="Phone or Email"
                      required
                    />
                    <input
                      value={referralCode}
                      onChange={(e) => setReferralCode(e.target.value.toUpperCase())}
                      placeholder="Referral Code (e.g. ABCD-1234)"
                      required
                    />
                    <button className="btn primary full-btn" type="submit" disabled={busy}>
                      {busy ? 'Verifying…' : 'Get 24h Trial / Submit Referral'}
                    </button>
                  </form>
                  {pendingNotice && <p className="notice" style={{ marginTop: '10px', fontSize: '0.85rem' }}>{pendingNotice}</p>}
                </div>

                <hr style={{ margin: '14px 0', border: '0', borderTop: '1px solid #e2e8f0' }} />

                {/* Direct UPI / UTR Unlock */}
                <div className="upi-toggle-wrap">
                  <button type="button" className="text-btn" onClick={() => setShowUtr(!showUtr)}>
                    {showUtr ? 'Hide Direct UPI / UTR Payment' : 'Or Pay Instantly via UPI (Instant Access)'}
                  </button>
                </div>

                {showUtr && (
                  <div className="upi-section-wrap" style={{ marginTop: '10px' }}>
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

                    <form onSubmit={handleUnlockUtr} className="utr-form" style={{ marginTop: '10px' }}>
                      <label htmlFor="utr-input">Enter 12-Digit UPI Ref / UTR Number:</label>
                      <input
                        id="utr-input"
                        value={utr}
                        onChange={(e) => setUtr(e.target.value.replace(/\D/g, '').slice(0, 12))}
                        placeholder="e.g. 432109876543"
                        maxLength={12}
                        required
                      />
                      <button className="btn primary full-btn" type="submit" disabled={busy || utr.length !== 12}>
                        {busy ? 'Verifying UTR…' : 'Unlock Instant Access'}
                      </button>
                    </form>
                  </div>
                )}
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
