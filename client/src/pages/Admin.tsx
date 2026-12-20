import { useState, type FormEvent } from 'react';
import type { AccessCode, PublicConfig, ReferralSubmission, Validity } from '../../../shared/types';
import {
  adminDeleteCode,
  adminDeleteReferral,
  adminFetchCodes,
  adminFetchConfig,
  adminFetchReferrals,
  adminGenerateCode,
  adminSetBlocked,
  adminUpdateConfig,
  adminUpdateReferralStatus,
} from '../api';

const VALIDITIES: { value: Validity; label: string }[] = [
  { value: '1d', label: '1 day' },
  { value: '7d', label: '7 days' },
  { value: '30d', label: '30 days' },
  { value: 'lifetime', label: 'Lifetime' },
];

function statusOf(code: AccessCode): string {
  if (code.blocked) return 'Revoked';
  if (code.expiresAt && Date.parse(code.expiresAt) <= Date.now()) return 'Expired';
  return 'Active';
}

export default function Admin() {
  const [password, setPassword] = useState('');
  const [authed, setAuthed] = useState(false);
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [price, setPrice] = useState('0');
  const [upiId, setUpiId] = useState('');
  const [validity, setValidity] = useState<Validity>('7d');
  const [codes, setCodes] = useState<AccessCode[]>([]);
  const [referrals, setReferrals] = useState<ReferralSubmission[]>([]);
  const [genValidity, setGenValidity] = useState<Validity>('30d');
  const [paid, setPaid] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function load() {
    const [nextConfig, nextCodes, nextReferrals] = await Promise.all([
      adminFetchConfig(password),
      adminFetchCodes(password),
      adminFetchReferrals(password),
    ]);
    setConfig(nextConfig);
    setPrice(String(nextConfig.price));
    setUpiId(nextConfig.upiId);
    setValidity(nextConfig.validity || '7d');
    setCodes(nextCodes);
    setReferrals(nextReferrals);
  }

  async function login(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    try {
      await load();
      setAuthed(true);
    } catch (e: any) {
      setError(e?.message || 'Could not sign in');
    } finally {
      setBusy(false);
    }
  }

  async function saveConfig(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const next = await adminUpdateConfig(password, Number(price), upiId, validity);
      setConfig(next);
      setNotice('Configuration and validity updated.');
    } catch (e: any) {
      setError(e?.message || 'Could not save configuration');
    } finally {
      setBusy(false);
    }
  }

  async function generate(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setError(null);
    setNotice(null);
    try {
      const code = await adminGenerateCode(password, genValidity, paid);
      setCodes((prev) => [code, ...prev]);
      setNotice(`Generated ${code.code} (${paid ? 'Paid' : 'Free'}, ${genValidity}).`);
    } catch (e: any) {
      setError(e?.message || 'Could not generate code');
    } finally {
      setBusy(false);
    }
  }

  async function toggleBlock(code: AccessCode) {
    setBusy(true);
    setError(null);
    try {
      const updated = await adminSetBlocked(password, code.id, !code.blocked);
      setCodes((prev) => prev.map((c) => (c.id === updated.id ? updated : c)));
    } catch (e: any) {
      setError(e?.message || 'Could not update code');
    } finally {
      setBusy(false);
    }
  }

  async function remove(code: AccessCode) {
    if (!window.confirm(`Delete ${code.code}? This cannot be undone.`)) return;
    setBusy(true);
    setError(null);
    try {
      await adminDeleteCode(password, code.id);
      setCodes((prev) => prev.filter((c) => c.id !== code.id));
    } catch (e: any) {
      setError(e?.message || 'Could not delete code');
    } finally {
      setBusy(false);
    }
  }

  async function updateRefStatus(id: string, status: 'approved' | 'rejected' | 'revoked') {
    setBusy(true);
    setError(null);
    try {
      const updated = await adminUpdateReferralStatus(password, id, status);
      setReferrals((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
      setNotice(`Referral status updated to ${status}.`);
    } catch (e: any) {
      setError(e?.message || 'Could not update referral status');
    } finally {
      setBusy(false);
    }
  }

  async function removeRef(id: string) {
    if (!window.confirm('Delete this referral submission?')) return;
    setBusy(true);
    setError(null);
    try {
      await adminDeleteReferral(password, id);
      setReferrals((prev) => prev.filter((r) => r.id !== id));
    } catch (e: any) {
      setError(e?.message || 'Could not delete referral');
    } finally {
      setBusy(false);
    }
  }

  if (!authed) {
    return (
      <main className="page lock">
        <section className="lock-card">
          <h1>Admin</h1>
          <p className="muted">Enter the admin password to manage access.</p>
          <form onSubmit={login} className="lock-form">
            <label htmlFor="admin-password">Admin password</label>
            <input
              id="admin-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              autoComplete="off"
              required
            />
            {error && <p className="error">{error}</p>}
            <button className="btn primary" type="submit" disabled={busy || !password}>
              {busy ? 'Checking…' : 'Open admin panel'}
            </button>
          </form>
          <p className="hint"><a href="/">← Back to app</a></p>
        </section>
      </main>
    );
  }

  return (
    <main className="page admin">
      <header className="admin-header">
        <h1>Admin panel</h1>
        <a href="/">Open app →</a>
      </header>
      {notice && <p className="notice">{notice}</p>}
      {error && <p className="error">{error}</p>}

      <section className="admin-section">
        <h2>Subscription Price, UPI ID &amp; Default Validity</h2>
        <form onSubmit={saveConfig} className="admin-form">
          <label>
            Price in ₹ (0 shows FREE)
            <input type="number" min="0" max="1000000" value={price} onChange={(e) => setPrice(e.target.value)} required />
          </label>
          <label>
            UPI ID
            <input value={upiId} onChange={(e) => setUpiId(e.target.value)} required />
          </label>
          <label>
            Validity Period
            <select value={validity} onChange={(e) => setValidity(e.target.value as Validity)}>
              {VALIDITIES.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
            </select>
          </label>
          <button className="btn primary" type="submit" disabled={busy}>Save</button>
        </form>
        <p className="muted">Live preview: <strong>{config ? config.priceLabel : '…'}</strong> · {config?.upiId} · Validity: {config?.validity}</p>
      </section>

      <section className="admin-section">
        <h2>Generate VIP Access Code</h2>
        <form onSubmit={generate} className="admin-form">
          <label>
            Validity
            <select value={genValidity} onChange={(e) => setGenValidity(e.target.value as Validity)}>
              {VALIDITIES.map((v) => <option key={v.value} value={v.value}>{v.label}</option>)}
            </select>
          </label>
          <label className="checkbox-label">
            <input type="checkbox" checked={paid} onChange={(e) => setPaid(e.target.checked)} />
            Paid code
          </label>
          <button className="btn primary" type="submit" disabled={busy}>Generate</button>
        </form>
      </section>

      <section className="admin-section">
        <h2>Hybrid Referral &amp; Trial Submissions ({referrals.length})</h2>
        <div className="code-list">
          {referrals.length === 0 && <p className="muted">No referral submissions yet.</p>}
          {referrals.map((ref) => (
            <div className="code-row" key={ref.id}>
              <div className="code-main">
                <strong className="code-value">{ref.name} ({ref.contact})</strong>
                <span className="badge free">Code: {ref.referralCode}</span>
                <span className={`badge ${ref.status === 'approved' || ref.status === 'trial' ? 'active' : ref.status === 'pending' ? 'free' : 'blocked'}`}>
                  {ref.status.toUpperCase()}
                </span>
              </div>
              <div className="code-meta">
                Device: {ref.deviceId} · Created: {new Date(ref.createdAt).toLocaleString()}
                {ref.expiresAt ? ` · Expires: ${new Date(ref.expiresAt).toLocaleString()}` : ''}
                {ref.lastActiveAt ? ` · Last active: ${new Date(ref.lastActiveAt).toLocaleString()}` : ''}
              </div>
              <div className="code-actions">
                {ref.status !== 'approved' && (
                  <button className="btn primary" onClick={() => void updateRefStatus(ref.id, 'approved')} disabled={busy}>
                    Approve
                  </button>
                )}
                {ref.status !== 'rejected' && (
                  <button className="btn secondary" onClick={() => void updateRefStatus(ref.id, 'rejected')} disabled={busy}>
                    Reject
                  </button>
                )}
                {ref.status !== 'revoked' && (
                  <button className="btn danger" onClick={() => void updateRefStatus(ref.id, 'revoked')} disabled={busy}>
                    Revoke
                  </button>
                )}
                <button className="btn danger" onClick={() => void removeRef(ref.id)} disabled={busy}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      </section>

      <section className="admin-section">
        <h2>Access Codes &amp; UTR Submissions ({codes.length})</h2>
        <div className="code-list">
          {codes.length === 0 && <p className="muted">No codes or UTR logs yet.</p>}
          {codes.map((code) => (
            <div className="code-row" key={code.id}>
              <div className="code-main">
                <strong className="code-value">{code.code}</strong>
                <span className={`badge ${code.paid ? 'paid' : 'free'}`}>{code.paid ? 'Paid / UTR' : 'Free'}</span>
                <span className={`badge ${statusOf(code).toLowerCase()}`}>{statusOf(code)}</span>
              </div>
              <div className="code-meta">
                {VALIDITIES.find((v) => v.value === code.validity)?.label} · created {new Date(code.createdAt).toLocaleDateString()}
                {code.expiresAt ? ` · expires ${new Date(code.expiresAt).toLocaleDateString()}` : ' · never expires'}
                {code.lastUsedAt ? ` · last used ${new Date(code.lastUsedAt).toLocaleString()}` : ''}
              </div>
              <div className="code-actions">
                <button className="btn secondary" onClick={() => void toggleBlock(code)} disabled={busy}>
                  {code.blocked ? 'Unblock' : 'Revoke'}
                </button>
                <button className="btn danger" onClick={() => void remove(code)} disabled={busy}>Delete</button>
              </div>
            </div>
          ))}
        </div>
      </section>
    </main>
  );
}
