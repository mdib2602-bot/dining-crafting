import { useCallback, useEffect, useState } from 'react';
import QRCode from 'qrcode';
import { io } from 'socket.io-client';
import { apiFetch } from '../../shared/api';
import { formatDateTime } from '../../shared/format';
import { useLang } from '../../shared/i18n';

type IpadState = {
  label: string;
  qrSlug: string;
  currentQrToken: string;
  qrRotatedAt: string;
  lanHost: string | null;
};

export function TableIpadPage({ tableSlug, onNavigate }: { tableSlug: string; onNavigate?: (path: string) => void }) {
  const [lang, setLang] = useLang();
  const [state, setState] = useState<IpadState | null>(null);
  const [svg, setSvg] = useState('');
  const [error, setError] = useState('');

  useEffect(() => {
    sessionStorage.removeItem('dinecraft.tablet_slug');
  }, [tableSlug]);

  const loadIpad = useCallback(async () => {
    setError('');
    try {
      const data = await apiFetch<IpadState>(`/api/ipad/${encodeURIComponent(tableSlug)}`);
      setState(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Unable to load table QR.');
    }
  }, [tableSlug]);

  useEffect(() => {
    void loadIpad();
    const socket = io();
    socket.on('connect', () => {
      socket.emit('subscribe:ipad', tableSlug);
      void loadIpad();
    });
    socket.on('ipad:changed', () => {
      void loadIpad();
    });
    const poll = setInterval(() => {
      void loadIpad();
    }, 3000);
    return () => {
      clearInterval(poll);
      socket.disconnect();
    };
  }, [tableSlug, loadIpad]);

  const qrOrigin =
    state?.lanHost && (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1')
      ? `${window.location.protocol}//${state.lanHost}${window.location.port ? `:${window.location.port}` : ''}`
      : window.location.origin;
  const menuUrl = state ? `${qrOrigin}/table/${state.currentQrToken}` : '';

  useEffect(() => {
    if (!menuUrl) return;
    let mounted = true;
    QRCode.toString(menuUrl, { type: 'svg', margin: 2, width: 280 })
      .then(output => {
        if (mounted) setSvg(output);
      })
      .catch(() => {
        if (mounted) setSvg('');
      });
    return () => {
      mounted = false;
    };
  }, [menuUrl]);

  return (
    <div className="cx cx-ipad-page">
      <div className="cx-topbar">
        <span className="cx-brand">
          Dine<span>Craft</span>
        </span>
        <div className="cx-topbar-right">
          <button
            type="button"
            className="cx-table-pill"
            aria-label="Switch language EN / TR"
            onClick={() => setLang(lang === 'en' ? 'tr' : 'en')}
            style={{ cursor: 'pointer', fontWeight: 700 }}
          >
            {lang === 'en' ? 'EN | TR' : 'TR | EN'}
          </button>
          <span className="cx-table-pill">{state?.label ?? tableSlug.toUpperCase()}</span>
        </div>
      </div>

      <main className="cx-content cx-ipad-wrap">
        <article className="cx-card cx-ipad-card">
          <p className="cx-eyebrow cx-ipad-eyebrow">TABLE CONCIERGE · QR STAND</p>
          <h1>{state?.label ?? tableSlug}</h1>
          <p className="cx-muted">
            Scan with your phone camera (works on 5G, 4G, 3G, or Wi-Fi) to open the menu and order to your shared table bill.
          </p>
          {error && (
            <div className="cx-alert" role="alert">
              <span>{error}</span>
              <button type="button" className="cx-retry" onClick={() => void loadIpad()}>
                Retry
              </button>
            </div>
          )}
          {svg && <div className="cx-qr-box" dangerouslySetInnerHTML={{ __html: svg }} />}
          {state && (
            <>
              <p className="cx-muted small cx-qr-meta">
                Active token: <code>{state.currentQrToken}</code> · Updated {formatDateTime(state.qrRotatedAt)}
              </p>
              <a
                className="cx-cta inline"
                href={`/table/${encodeURIComponent(state.currentQrToken)}`}
                onClick={e => {
                  sessionStorage.setItem('dinecraft.tablet_slug', state.qrSlug);
                  if (onNavigate) {
                    e.preventDefault();
                    onNavigate(`/table/${encodeURIComponent(state.currentQrToken)}`);
                  }
                }}
              >
                Open Menu Directly
              </a>
            </>
          )}
        </article>
      </main>
    </div>
  );
}
