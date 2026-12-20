import { useEffect, useState } from 'react';
import type { PersonaCard, PublicConfig } from '../../shared/types';
import { fetchPersonas, fetchPublicConfig, verifyAccess } from './api';
import { clearSession, getAccessCode } from './session';
import Home from './pages/Home';
import Chat from './pages/Chat';
import Admin from './pages/Admin';
import LockScreen from './components/LockScreen';
import SplashIntro from './components/SplashIntro';

function ProtectedApp() {
  const [config, setConfig] = useState<PublicConfig | null>(null);
  const [checking, setChecking] = useState(true);
  const [unlocked, setUnlocked] = useState(false);
  const [personas, setPersonas] = useState<PersonaCard[] | null>(null);
  const [selected, setSelected] = useState<PersonaCard | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      try {
        const next = await fetchPublicConfig();
        if (active) setConfig(next);
      } catch (e: any) {
        if (active) setError(e?.message || 'Could not load configuration');
      }

      const existing = getAccessCode();
      if (existing) {
        try {
          await verifyAccess(existing);
          if (active) setUnlocked(true);
        } catch {
          clearSession();
          if (active) setUnlocked(false);
        }
      }
      if (active) setChecking(false);
    })();
    return () => {
      active = false;
    };
  }, []);

  useEffect(() => {
    if (!unlocked) return;
    setError(null);
    fetchPersonas()
      .then(setPersonas)
      .catch((e: any) => {
        const message = e?.message || 'Could not load personas';
        if (/access|blocked|expired/i.test(message)) {
          clearSession();
          setUnlocked(false);
          return;
        }
        setError(message);
      });
  }, [unlocked]);

  if (checking) {
    return <main className="page"><p className="muted">Loading…</p></main>;
  }

  if (!unlocked) {
    return <LockScreen config={config} onUnlocked={() => setUnlocked(true)} />;
  }

  if (selected) {
    return <Chat persona={selected} onBack={() => setSelected(null)} />;
  }

  return <Home personas={personas} error={error} onSelect={setSelected} />;
}

export default function App() {
  const [showSplash, setShowSplash] = useState(true);

  if (window.location.pathname.startsWith('/admin')) return <Admin />;

  if (showSplash) {
    return <SplashIntro onFinish={() => setShowSplash(false)} />;
  }

  return <ProtectedApp />;
}
