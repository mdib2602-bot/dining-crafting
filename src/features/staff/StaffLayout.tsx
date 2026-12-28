import { useEffect, useState } from 'react';
import type { FormEvent, ReactNode } from 'react';
import { apiFetch, getStoredStaffToken, setStoredStaffToken } from '../../shared/api';
import { useLang } from '../../shared/i18n';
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

const ROLE_LABELS_TR: Record<StaffRole, string> = {
  kitchen: 'Mutfak',
  cashier: 'Kasa',
  admin: 'Yönetici',
  administration: 'Yönetim'
};

const ROLE_TR_LOWER: Record<StaffRole, string> = {
  kitchen: 'mutfak',
  cashier: 'kasa',
  admin: 'yönetici',
  administration: 'yönetim'
};

const ROLE_TR_UPPER: Record<StaffRole, string> = {
  kitchen: 'MUTFAK',
  cashier: 'KASA',
  admin: 'YÖNETİCİ',
  administration: 'YÖNETİM'
};

export function StaffLayout({ requiredRole, title, subtitle, onNavigate, children }: Props) {
  const [lang, setLang] = useLang();
  const [token, setToken] = useState<string>(() => getStoredStaffToken());
  const [user, setUser] = useState<StaffUser | null>(null);
  const [checking, setChecking] = useState<boolean>(() => Boolean(getStoredStaffToken()));
  const [username, setUsername] = useState('');
  const [passcode, setPasscode] = useState('');
  const [loginError, setLoginError] = useState('');
  const [busy, setBusy] = useState(false);
  const [showChangePw, setShowChangePw] = useState(false);
  const [currPw, setCurrPw] = useState('');
  const [nextPw, setNextPw] = useState('');
  const [pwMsg, setPwMsg] = useState('');
  const [pwErr, setPwErr] = useState('');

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
    setShowChangePw(false);
  }

  async function handleChangePasscode(event: FormEvent) {
    event.preventDefault();
    setBusy(true);
    setPwErr('');
    setPwMsg('');
    try {
      const res = await apiFetch<{ token: string; user: StaffUser }>('/api/staff/change-passcode', {
        method: 'POST',
        token,
        body: { currentPasscode: currPw, newPasscode: nextPw }
      });
      setStoredStaffToken(res.token);
      setToken(res.token);
      setUser(res.user);
      setCurrPw('');
      setNextPw('');
      setPwMsg('Passcode updated. Older sessions were signed out.');
    } catch (err) {
      setPwErr(err instanceof Error ? err.message : 'Could not change passcode.');
    } finally {
      setBusy(false);
    }
  }

  const authorized = Boolean(user && user.role === requiredRole);
  const roleArticle = /^[aeiou]/i.test(requiredRole) ? 'an' : 'a';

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
          <button
            type="button"
            className="ghost-light-btn"
            aria-label="Switch language EN / TR"
            onClick={() => setLang(lang === 'en' ? 'tr' : 'en')}
            style={{ fontWeight: 700, padding: '4px 9px' }}
          >
            {lang === 'en' ? 'EN | TR' : 'TR | EN'}
          </button>
          <span>{lang === 'tr' ? ROLE_LABELS_TR[requiredRole] : ROLE_LABELS[requiredRole]}</span>
          {user && (
            <>
              <span>· {user.name}</span>
              <button
                type="button"
                className="ghost-light-btn"
                onClick={() => {
                  setPwErr('');
                  setPwMsg('');
                  setShowChangePw(prev => !prev);
                }}
              >
                Passcode
              </button>
              <button type="button" className="ghost-light-btn" onClick={signOut}>
                Sign out
              </button>
            </>
          )}
        </div>
      </header>

      {showChangePw && user && (
        <div style={{ maxWidth: 1180, margin: '12px auto 0', padding: '0 20px' }}>
          <article className="panel-card" style={{ padding: 16 }}>
            <div className="catalog-head">
              <div>
                <p className="eyebrow">ACCOUNT SECURITY</p>
                <h3>{lang === 'tr' ? `Şifremi değiştir (${user.username})` : `Change my passcode (${user.username})`}</h3>
              </div>
              <button type="button" className="ghost-btn" onClick={() => setShowChangePw(false)}>
                Close
              </button>
            </div>
            {pwErr && <div className="error-banner" role="alert"><span>{pwErr}</span></div>}
            {pwMsg && <div className="notice-banner" role="status"><span>{pwMsg}</span></div>}
            <form className="form-inline" style={{ marginTop: 10, flexWrap: 'wrap', gap: 10 }} onSubmit={e => void handleChangePasscode(e)}>
              <input
                type="password"
                placeholder="Current passcode"
                autoComplete="current-password"
                value={currPw}
                required
                onChange={e => setCurrPw(e.target.value)}
              />
              <input
                type="password"
                placeholder="New passcode (6+ chars)"
                autoComplete="new-password"
                minLength={6}
                value={nextPw}
                required
                onChange={e => setNextPw(e.target.value)}
              />
              <button type="submit" disabled={busy}>
                {busy ? 'Saving...' : 'Update passcode'}
              </button>
            </form>
          </article>
        </div>
      )}

      <main className="staff-main">
        <section className="hero staff-hero">
          <div>
            <p className="eyebrow">{lang === 'tr' ? `DINECRAFT ${ROLE_TR_UPPER[requiredRole]}` : `DINECRAFT ${requiredRole.toUpperCase()}`}</p>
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
            <h2>{lang === 'tr' ? `Bir ${ROLE_TR_LOWER[requiredRole]} hesabı ile giriş yapın` : `Sign in with ${roleArticle} ${requiredRole} account`}</h2>
            {user && user.role !== requiredRole && (
              <div className="error-banner" role="alert">
                {lang === 'tr' ? (
                  <span>
                    <strong>{user.name}</strong> ({ROLE_TR_LOWER[user.role]}) olarak giriş yapıldı;{' '}
                    <code>/{requiredRole}</code> sayfasına erişemez.
                  </span>
                ) : (
                  <span>
                    Signed in as <strong>{user.name}</strong> (role: <code>{user.role}</code>), which cannot access{' '}
                    <code>/{requiredRole}</code>.
                  </span>
                )}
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
