import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { apiFetch, getStoredStaffToken, setStoredStaffToken } from '../../shared/api';
import type { StaffRole, StaffUser } from '../../shared/types';

type Props = {
  requiredRole: StaffRole;
  title: string;
  subtitle: string;
  onNavigate: (path: string) => void;
  children: (auth: { token: string; user: StaffUser }) => ReactNode;
};

const ROLE_LABELS: Record<StaffRole, string> = {
  kitchen: 'Kitchen',
  cashier: 'Cashier',
  admin: 'Admin',
  administration: 'Administration'
};

export function StaffLayout({ requiredRole, title, subtitle, onNavigate, children }: Props) {
  const [token, setToken] = useState<string>(() => getStoredStaffToken());
  const [user, setUser] = useState<StaffUser | null>(null);
  const [checking, setChecking] = useState<boolean>(() => Boolean(getStoredStaffToken()));
  const [username, setUsername] = useState('');
  const [passcode, setPasscode] = useState('');
  const [loginError, setLoginError] = useState('');
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!token) {
      setUser(null);
      setChecking(false);
      return;
    }
    let active = true;
    setChecking(true);
    apiFetch<{ user: StaffUser }>('/api/staff/me', { token })
      .then(res => {
        if (active) setUser(res.user);
      })
      .catch(() => {
        if (active) {
          setStoredStaffToken('');
          setToken('');
          setUser(null);
        }
      })
      .finally(() => {
        if (active) setChecking(false);
      });
    return () => {
      active = false;
    };
  }, [token]);

  async function handleLogin(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setLoginError('');
    try {
      const res = await apiFetch<{ token: string; user: StaffUser }>('/api/staff/login', {
        method: 'POST',
        body: { username, passcode }
      });
      setStoredStaffToken(res.token);
      setToken(res.token);
      setUser(res.user);
      setPasscode('');
    } catch (err) {
      setLoginError(err instanceof Error ? err.message : 'Sign-in failed.');
    } finally {
      setBusy(false);
    }
  }

  function signOut() {
    setStoredStaffToken('');
    setToken('');
    setUser(null);
    setLoginError('');
  }

  const authorized = Boolean(user && user.role === requiredRole);

  return (
    <div className="staff-shell">
      <header className="staff-header">
        <a
          className="brand"
          href={`/${requiredRole}`}
          onClick={e => {
            e.preventDefault();
            onNavigate(`/${requiredRole}`);
          }}
        >
          Dine<span>Craft</span>
        </a>
        <div className="staff-user-pill">
          <span>{ROLE_LABELS[requiredRole]}</span>
          {user && (
            <>
              <span>· {user.name}</span>
              <button type="button" className="ghost-light-btn" onClick={signOut}>
                Sign out
              </button>
            </>
          )}
        </div>
      </header>

      <main className="staff-main">
        <section className="hero staff-hero">
          <div>
            <p className="eyebrow">DINECRAFT {requiredRole.toUpperCase()}</p>
            <h1>{title}</h1>
            {subtitle && <p className="hero-copy">{subtitle}</p>}
          </div>
        </section>

        {checking ? (
          <article className="status-card">
            <h2>Checking staff session...</h2>
          </article>
        ) : authorized && user ? (
          children({ token, user })
        ) : (
          <article className="access-card">
            <p className="eyebrow">ROLE-PROTECTED CONSOLE</p>
            <h2>Sign in with a {requiredRole} account</h2>
            {user && user.role !== requiredRole && (
              <div className="error-banner" role="alert">
                <span>
                  Signed in as <strong>{user.name}</strong> (role: <code>{user.role}</code>), which cannot access{' '}
                  <code>/{requiredRole}</code>.
                </span>
                <button type="button" className="retry-btn" onClick={signOut}>
                  Switch account
                </button>
              </div>
            )}
            {loginError && (
              <div className="error-banner" role="alert">
                <span>{loginError}</span>
              </div>
            )}
            <form className="login-form" onSubmit={e => void handleLogin(e)}>
              <label>
                Username
                <input
                  type="text"
                  value={username}
                  required
                  autoComplete="username"
                  placeholder={requiredRole === 'administration' ? 'director' : requiredRole}
                  onChange={e => setUsername(e.target.value)}
                />
              </label>
              <label>
                Passcode
                <input
                  type="password"
                  value={passcode}
                  required
                  autoComplete="current-password"
                  onChange={e => setPasscode(e.target.value)}
                />
              </label>
              <button type="submit" disabled={busy}>
                {busy ? 'Signing in...' : 'Unlock console'}
              </button>
            </form>
          </article>
        )}
      </main>
    </div>
  );
}
