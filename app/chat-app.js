'use client';

import { useEffect, useMemo, useState } from 'react';
import { ArrowRight, KeyRound, LockKeyhole, MessageSquare, UserRound } from 'lucide-react';
import { api, Brand, Busy, Field } from './ui';
import { Workspace } from './workspace';

function SignIn({ onSignIn, initialError }) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');

  async function submit(event) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    setBusy(true);
    setError('');
    try {
      const { user } = await api('/session', { method: 'POST', body: Object.fromEntries(form) });
      onSignIn(user);
    } catch (error) {
      setError(error.status ? error.message : 'Could not connect. Try again.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <section className="sign-in">
      <header className="app-bar">
        <Brand />
        <span className="secure-icon">
          <LockKeyhole size={17} aria-label="Private workspace" />
        </span>
      </header>
      <div className="sign-in-main">
        <div className="signin-visual" aria-hidden="true">
          <div className="visual-grid" />
          <span className="visual-message first">
            <MessageSquare size={33} strokeWidth={1.6} />
            <span />
          </span>
          <span className="visual-message second">
            <i />
            <i />
            <i />
          </span>
        </div>
        <h1>Sign in</h1>
        <form className="sign-in-form" onSubmit={submit}>
          <Field
            icon={UserRound}
            label="Username"
            name="username"
            autoComplete="username"
            autoCapitalize="none"
            spellCheck={false}
            required
            maxLength={32}
          />
          <Field
            icon={KeyRound}
            label="Password"
            name="password"
            type="password"
            autoComplete="current-password"
            required
            maxLength={128}
          />
          {(error || initialError) && (
            <p className="error" role="alert">
              {error || initialError}
            </p>
          )}
          <button className="primary-button sign-in-button" disabled={busy}>
            {busy ? (
              <Busy />
            ) : (
              <>
                Sign in <ArrowRight size={19} aria-hidden="true" />
              </>
            )}
          </button>
        </form>
      </div>
    </section>
  );
}

export default function ChatApp() {
  const [user, setUser] = useState(null);
  const [initialError, setInitialError] = useState('');
  const [theme, setTheme] = useState('light');
  const [systemDark, setSystemDark] = useState(false);
  const { onAccount, onSignOut } = useMemo(
    () => ({
      onAccount: (account) => {
        setInitialError('');
        setUser(account);
      },
      onSignOut: () => {
        setInitialError('');
        setUser(null);
      },
    }),
    [],
  );

  useEffect(() => {
    const request = new AbortController();
    api('/session', { signal: request.signal })
      .then(({ user }) => onAccount(user))
      .catch((error) => {
        if (!request.signal.aborted && error.status !== 401)
          setInitialError(error.status === 503 ? error.message : 'Could not connect. Try signing in again.');
      });
    return () => request.abort();
  }, [onAccount]);

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)');
    const sync = () => setSystemDark(media.matches);
    try {
      const stored = localStorage.getItem('internal-chat-appearance');
      if (['light', 'dark', 'system'].includes(stored)) setTheme(stored);
    } catch {}
    sync();
    media.addEventListener('change', sync);
    return () => media.removeEventListener('change', sync);
  }, []);

  function chooseTheme(value) {
    setTheme(value);
    try {
      localStorage.setItem('internal-chat-appearance', value);
    } catch {}
  }

  const appearance = theme === 'system' ? (systemDark ? 'dark' : 'light') : theme;
  return (
    <main className="stage" data-theme={appearance}>
      <div className="app-shell">
        {user ? (
          <Workspace
            key={user.id}
            user={user}
            onAccount={onAccount}
            onSignOut={onSignOut}
            theme={theme}
            onTheme={chooseTheme}
          />
        ) : (
          <SignIn onSignIn={onAccount} initialError={initialError} />
        )}
      </div>
    </main>
  );
}
