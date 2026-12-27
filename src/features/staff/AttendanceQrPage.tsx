import { useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { apiFetch } from '../../shared/api';
import { formatDateTime } from '../../shared/format';
import { useLang } from '../../shared/i18n';

type QrMeta = {
  valid: boolean;
  rotatedAt: string;
  shiftStartTime: string;
};

type ScanResult = {
  action: 'clock_in' | 'clock_out';
  staffName: string;
  role: string;
  status?: 'present' | 'late';
  clockIn: string;
  clockOut?: string;
  durationMinutes?: number;
};

export function AttendanceQrPage({ token }: { token: string }) {
  const [lang, setLang] = useLang();
  const [meta, setMeta] = useState<QrMeta | null>(null);
  const [expiredError, setExpiredError] = useState('');
  const [username, setUsername] = useState('');
  const [passcode, setPasscode] = useState('');
  const [notes, setNotes] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState('');
  const [result, setResult] = useState<ScanResult | null>(null);
  const [clockText, setClockText] = useState(() => formatDateTime(new Date().toISOString()));

  useEffect(() => {
    const timer = setInterval(() => {
      setClockText(formatDateTime(new Date().toISOString()));
    }, 15_000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    setExpiredError('');
    setMeta(null);
    apiFetch<QrMeta>(`/api/attendance-qr/${encodeURIComponent(token)}`)
      .then(setMeta)
      .catch(err => {
        setExpiredError(err instanceof Error ? err.message : 'This attendance QR code is no longer valid.');
      });
  }, [token]);

  async function submitCheckIn(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    setResult(null);
    try {
      const res = await apiFetch<ScanResult>(`/api/attendance-qr/${encodeURIComponent(token)}/scan`, {
        method: 'POST',
        body: { username, passcode, notes }
      });
      setResult(res);
      setPasscode('');
      setNotes('');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not record attendance.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className="staff-shell" style={{ minHeight: '100vh', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: 20 }}>
      <article className="panel-card" style={{ width: 'min(460px, 100%)' }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10 }}>
          <p className="eyebrow">DINECRAFT · STAFF ATTENDANCE</p>
          <button
            type="button"
            className="ghost-btn"
            style={{ padding: '4px 10px', fontSize: 12, fontWeight: 700 }}
            onClick={() => setLang(lang === 'en' ? 'tr' : 'en')}
          >
            {lang === 'en' ? 'EN | TR' : 'TR | EN'}
          </button>
        </div>
        <h1>Shift Check-In / Out</h1>
        <p className="muted small" style={{ marginBottom: 14 }}>
          {clockText}
          {meta ? ` · On-time cutoff ${meta.shiftStartTime}` : ''}
        </p>

        {expiredError ? (
          <div className="error-banner" role="alert">
            <span>{expiredError}</span>
          </div>
        ) : result ? (
          <div className="stack">
            <div className="status-card" style={{ borderColor: 'rgba(63, 185, 132, 0.5)' }}>
              <p className="eyebrow">{result.action === 'clock_in' ? 'CLOCKED IN' : 'CLOCKED OUT'}</p>
              <h2>{result.staffName}</h2>
              <p className="muted small" style={{ textTransform: 'capitalize' }}>Role: {result.role}</p>
              {result.action === 'clock_in' ? (
                <p style={{ marginTop: 10 }}>
                  Checked in at <strong>{formatDateTime(result.clockIn)}</strong>{' '}
                  <span className={`badge ${result.status === 'late' ? 'yellow' : 'green'}`}>
                    {result.status === 'late' ? 'Late' : 'Present'}
                  </span>
                </p>
              ) : (
                <p style={{ marginTop: 10 }}>
                  Shift: <strong>{formatDateTime(result.clockIn)}</strong> → <strong>{formatDateTime(result.clockOut)}</strong>
                  <br />
                  Total duration: <strong>{Math.floor((result.durationMinutes ?? 0) / 60)}h {(result.durationMinutes ?? 0) % 60}m</strong>
                </p>
              )}
            </div>
            <button type="button" className="ghost-btn" onClick={() => setResult(null)}>
              Check in another staff member
            </button>
          </div>
        ) : (
          <form className="stack" onSubmit={e => void submitCheckIn(e)}>
            {error && (
              <div className="error-banner" role="alert">
                <span>{error}</span>
              </div>
            )}
            <label>
              Username
              <input
                value={username}
                autoComplete="username"
                required
                placeholder="e.g. kitchen"
                onChange={e => setUsername(e.target.value.toLowerCase())}
              />
            </label>
            <label>
              Passcode
              <input
                type="password"
                value={passcode}
                autoComplete="current-password"
                required
                placeholder="Enter your passcode"
                onChange={e => setPasscode(e.target.value)}
              />
            </label>
            <label>
              Note (optional)
              <input
                value={notes}
                maxLength={120}
                placeholder="Morning shift, break, etc."
                onChange={e => setNotes(e.target.value)}
              />
            </label>
            <button type="submit" disabled={busy || !meta}>
              {busy ? 'Recording...' : 'Clock In / Clock Out'}
            </button>
            <p className="muted small">
              If you are currently off shift, this clocks you <strong>in</strong>. If you already clocked in, this clocks you <strong>out</strong>.
            </p>
          </form>
        )}
      </article>
    </div>
  );
}
