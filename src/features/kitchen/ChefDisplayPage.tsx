import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { ApiError, apiFetch, getStoredStaffToken, setStoredStaffToken } from '../../shared/api';
import { formatTime, timing } from '../../shared/format';
import { localizeAddonName, localizeSize, localizeVariantName, useLang } from '../../shared/i18n';
import { printKitchenTicket } from '../../shared/print';
import type { KitchenOrder, StaffUser } from '../../shared/types';
import { SocketStatusPill } from '../staff/SocketStatusPill';
import { StaffLayout } from '../staff/StaffLayout';

type StationFilter = 'all' | 'oven' | 'grill' | 'cold' | 'bar';

function itemMatchesStation(item: KitchenOrder['items'][number], station: StationFilter): boolean {
  if (station === 'all') return true;
  const name = item.name.toLowerCase();
  if (station === 'bar') return /cola|sprite|fanta|gazoz|pellegrino|lemonade|tea|juice|cooler|drink|water/.test(name);
  if (station === 'oven') return /pizza|pide|flatbread|focaccia|lahmacun|kunefe/.test(name) || item.craftBase === 'pizza' || item.craftBase === 'pide-flatbread';
  if (station === 'cold') return /salad|burrata|baba|carpaccio|hummus|tiramisu|cheesecake|brulee|baklava|fondant/.test(name) || item.craftBase === 'salad-bowl';
  return !itemMatchesStation(item, 'bar') && !itemMatchesStation(item, 'cold') && !itemMatchesStation(item, 'oven');
}

function playChefChime() {
  try {
    const AudioCtx = window.AudioContext || (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
    if (!AudioCtx) return;
    const ctx = new AudioCtx();
    const nowT = ctx.currentTime;
    const beep = (freq: number, start: number, dur: number) => {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = 'sine';
      osc.frequency.setValueAtTime(freq, nowT + start);
      gain.gain.setValueAtTime(0.09, nowT + start);
      gain.gain.exponentialRampToValueAtTime(0.001, nowT + start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(nowT + start);
      osc.stop(nowT + start + dur);
    };
    beep(660, 0, 0.14);
    beep(880, 0.14, 0.22);
    beep(1046, 0.34, 0.26);
  } catch {
    // ignore autoplay restriction
  }
}

function ChefKdsBoard({ token, onNavigate }: { token: string; onNavigate: (path: string) => void }) {
  const [lang, setLang] = useLang();
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [station, setStation] = useState<StationFilter>('all');
  const [hideReady, setHideReady] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [socketConnected, setSocketConnected] = useState(false);
  const [isFullscreen, setIsFullscreen] = useState(Boolean(document.fullscreenElement));
  const [now, setNow] = useState(Date.now());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [error, setError] = useState('');
  const seenIdsRef = useRef<Set<string> | null>(null);

  const loadOrders = useCallback(async () => {
    try {
      const rows = await apiFetch<KitchenOrder[]>('/api/kitchen/orders', { token });
      setOrders(rows);
      setError('');
      const nextIds = new Set(rows.map(r => String(r.id)));
      if (seenIdsRef.current !== null && soundEnabled) {
        const hasNew = rows.some(r => !r.ready_at && !seenIdsRef.current!.has(String(r.id)));
        if (hasNew) playChefChime();
      }
      seenIdsRef.current = nextIds;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load kitchen orders.');
    }
  }, [token, soundEnabled]);

  useEffect(() => {
    void loadOrders();
    const socket = io();
    socket.on('connect', () => {
      setSocketConnected(true);
      socket.emit('subscribe:staff', { token, role: 'kitchen' }, (ack: { ok: boolean; error?: string }) => {
        if (!ack?.ok) setError(ack?.error ?? 'Socket authorization failed.');
      });
      void loadOrders();
    });
    socket.on('disconnect', () => setSocketConnected(false));
    socket.on('kitchen:changed', () => {
      void loadOrders();
    });
    return () => {
      socket.disconnect();
    };
  }, [token, loadOrders]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    const onFs = () => setIsFullscreen(Boolean(document.fullscreenElement));
    document.addEventListener('fullscreenchange', onFs);
    return () => document.removeEventListener('fullscreenchange', onFs);
  }, []);

  async function trigger(orderId: string, action: 'start' | 'ready') {
    setBusyId(orderId);
    setError('');
    try {
      await apiFetch<void>(`/api/kitchen/orders/${orderId}`, {
        method: 'POST',
        token,
        body: { action }
      });
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Kitchen action failed.');
    } finally {
      setBusyId(null);
    }
  }

  async function fireOrder(orderId: string) {
    setBusyId(orderId);
    setError('');
    try {
      await apiFetch<void>(`/api/staff/orders/${orderId}/fire`, { method: 'POST', token });
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not fire course.');
    } finally {
      setBusyId(null);
    }
  }

  function toggleFullscreen() {
    if (!document.fullscreenElement) {
      void document.documentElement.requestFullscreen?.().catch(() => undefined);
    } else {
      void document.exitFullscreen?.().catch(() => undefined);
    }
  }

  const waitingCount = useMemo(() => orders.filter(o => !o.started_at && !o.ready_at).length, [orders]);
  const cookingCount = useMemo(() => orders.filter(o => o.started_at && !o.ready_at).length, [orders]);
  const readyCount = useMemo(() => orders.filter(o => Boolean(o.ready_at)).length, [orders]);

  const visibleOrders = useMemo(
    () =>
      orders.filter(o => {
        if (hideReady && o.ready_at) return false;
        if (station !== 'all' && !o.items.some(item => itemMatchesStation(item, station))) return false;
        return true;
      }),
    [orders, hideReady, station]
  );

  const allDayCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of orders) {
      if (o.ready_at) continue;
      for (const item of o.items) {
        if (item.voidedAt) continue;
        if (station !== 'all' && !itemMatchesStation(item, station)) continue;
        const label = `${localizeVariantName({ name: item.name, name_tr: '' }, lang)} (${localizeSize(item.size, lang)})`;
        map.set(label, (map.get(label) ?? 0) + item.quantity);
      }
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 14);
  }, [orders, station, lang]);

  const clockStr = new Date(now).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', second: '2-digit' });

  return (
    <div
      style={{
        minHeight: '100vh',
        background: '#080706',
        color: '#f7f2e7',
        display: 'flex',
        flexDirection: 'column',
        fontFamily: 'inherit'
      }}
    >
      {/* Full-screen KDS Monitor Header */}
      <header
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 12,
          padding: 'clamp(10px, 3vw, 20px)',
          background: '#110f0d',
          borderBottom: '1px solid rgba(212, 175, 99, 0.25)',
          position: 'sticky',
          top: 0,
          zIndex: 20
        }}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: 12, flexWrap: 'wrap' }}>
          <span style={{ fontSize: '1.25rem', fontWeight: 800, letterSpacing: '0.02em' }}>
            Dine<span style={{ color: '#d4af63' }}>Craft</span>
          </span>
          <span
            style={{
              fontSize: '0.72rem',
              fontWeight: 700,
              letterSpacing: '0.12em',
              padding: '4px 10px',
              borderRadius: 999,
              border: '1px solid rgba(212, 175, 99, 0.4)',
              color: '#f3d9a4',
              background: 'rgba(212, 175, 99, 0.12)'
            }}
          >
            CHEF ORDER DISPLAY
          </span>
          <SocketStatusPill connected={socketConnected} />
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
          <span className="badge yellow" style={{ fontSize: '0.88rem', padding: '5px 12px' }}>
            Waiting: {waitingCount}
          </span>
          <span className="badge green" style={{ fontSize: '0.88rem', padding: '5px 12px', background: 'rgba(59, 130, 246, 0.22)', color: '#93c5fd', borderColor: 'rgba(96, 165, 250, 0.45)' }}>
            Cooking: {cookingCount}
          </span>
          <span className="badge green" style={{ fontSize: '0.88rem', padding: '5px 12px' }}>
            Ready: {readyCount}
          </span>
          <strong
            style={{
              fontVariantNumeric: 'tabular-nums',
              fontSize: '1.15rem',
              letterSpacing: '0.06em',
              color: '#f3d9a4',
              padding: '0 6px'
            }}
          >
            {clockStr}
          </strong>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button type="button" className="ghost-btn" onClick={() => setHideReady(p => !p)}>
            {hideReady ? 'Show Ready' : 'Hide Ready'}
          </button>
          <button
            type="button"
            className="ghost-btn"
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              if (next) playChefChime();
            }}
          >
            {soundEnabled ? 'Sound On' : 'Sound Muted'}
          </button>
          <button type="button" className="ghost-btn" onClick={toggleFullscreen}>
            {isFullscreen ? 'Exit Fullscreen' : 'Fullscreen'}
          </button>
          <button
            type="button"
            className="ghost-btn"
            style={{ fontWeight: 700 }}
            onClick={() => setLang(lang === 'en' ? 'tr' : 'en')}
          >
            {lang === 'en' ? 'EN | TR' : 'TR | EN'}
          </button>
          <button type="button" className="ghost-btn" onClick={() => onNavigate('/kitchen')}>
            ← Kitchen Console
          </button>
        </div>
      </header>

      {/* Compact Station Filter & All-Day Strip */}
      <div
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          flexWrap: 'wrap',
          gap: 10,
          padding: 'clamp(10px, 3vw, 20px)',
          background: '#161310',
          borderBottom: '1px solid rgba(255,255,255,0.08)'
        }}
      >
        <div className="filters-scroll" role="group" aria-label="Filter by kitchen station" style={{ marginBottom: 0 }}>
          {(
            [
              { id: 'all', label: 'All Stations' },
              { id: 'oven', label: 'Wood Oven' },
              { id: 'grill', label: 'Grill & Mains' },
              { id: 'cold', label: 'Cold & Patisserie' },
              { id: 'bar', label: 'Bar & Drinks' }
            ] as const
          ).map(st => (
            <button key={st.id} type="button" aria-pressed={station === st.id} onClick={() => setStation(st.id)}>
              {st.label}
            </button>
          ))}
        </div>

        {allDayCounts.length > 0 && (
          <div style={{ display: 'flex', alignItems: 'center', flexWrap: 'wrap', gap: 6 }}>
            <span className="muted small" style={{ fontWeight: 700, letterSpacing: '0.08em', marginRight: 4 }}>
              ALL-DAY:
            </span>
            {allDayCounts.map(([label, qty]) => (
              <span key={label} className="badge yellow" style={{ fontSize: '0.82rem' }}>
                {qty}× {label}
              </span>
            ))}
          </div>
        )}
      </div>

      {error && (
        <div className="error-banner" role="alert" style={{ margin: '12px 20px 0' }}>
          <span>{error}</span>
          <button type="button" className="retry-btn" onClick={() => void loadOrders()}>
            Retry
          </button>
        </div>
      )}

      {/* Main Orders-Only KDS Wall Grid */}
      <main style={{ flex: 1, padding: 'clamp(10px, 3vw, 20px)' }}>
        {visibleOrders.length === 0 ? (
          <div
            style={{
              minHeight: '62vh',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              textAlign: 'center',
              gap: 10,
              border: '1px dashed rgba(212, 175, 99, 0.25)',
              borderRadius: 20,
              background: 'rgba(255,255,255,0.02)'
            }}
          >
            <h2 style={{ fontSize: '1.8rem', margin: 0, color: '#f3d9a4' }}>
              All clear — no active orders
            </h2>
            <p className="muted" style={{ fontSize: '1.05rem', margin: 0 }}>
              New orders will appear here automatically with sound alert.
            </p>
          </div>
        ) : (
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 290px), 1fr))',
              gap: 16,
              alignItems: 'stretch'
            }}
          >
            {visibleOrders.map(order => {
              const state = timing(order, now);
              const isReady = Boolean(order.ready_at);
              const isStarted = Boolean(order.started_at) && !isReady;
              const isHeld = Boolean(order.held_until_fired) && !isReady;

              const accentColor = isReady
                ? '#34d399'
                : state.tone === 'red'
                  ? '#f87171'
                  : state.tone === 'yellow'
                    ? '#fbbf24'
                    : isStarted
                      ? '#60a5fa'
                      : '#d4af63';

              return (
                <article
                  key={order.id}
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    background: isReady ? 'rgba(16, 185, 129, 0.08)' : '#14110f',
                    border: `1px solid ${accentColor}55`,
                    borderTop: `6px solid ${accentColor}`,
                    borderRadius: 16,
                    padding: 18,
                    gap: 14,
                    boxShadow: state.tone === 'red' && !isReady ? '0 0 24px rgba(248, 113, 113, 0.18)' : 'none'
                  }}
                >
                  {/* Ticket Top Row */}
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                    <div>
                      <div style={{ fontSize: '1.65rem', fontWeight: 800, lineHeight: 1.1, letterSpacing: '0.01em' }}>
                        {order.label}
                      </div>
                      <div className="muted" style={{ fontSize: '0.92rem', marginTop: 4 }}>
                        Order #{order.id} · {formatTime(order.placed_at)}
                      </div>
                    </div>
                    <div style={{ textAlign: 'right' }}>
                      <div
                        style={{
                          fontSize: '1.55rem',
                          fontWeight: 800,
                          fontVariantNumeric: 'tabular-nums',
                          color: accentColor,
                          lineHeight: 1.1
                        }}
                      >
                        {state.clock}
                      </div>
                      <span className={`badge ${state.tone}`} style={{ marginTop: 4 }}>
                        {state.label}
                      </span>
                    </div>
                  </div>

                  {/* Held Course Banner */}
                  {isHeld && (
                    <div
                      style={{
                        padding: '8px 12px',
                        borderRadius: 10,
                        background: 'rgba(245, 158, 11, 0.18)',
                        border: '1px solid rgba(251, 191, 36, 0.55)',
                        color: '#fde68a',
                        fontWeight: 800,
                        fontSize: '0.9rem',
                        letterSpacing: '0.04em'
                      }}
                    >
                      HELD · {(order.course ?? 'course').toUpperCase()}
                    </div>
                  )}

                  {/* Prominent Allergy / Kitchen Note */}
                  {order.kitchen_note && (
                    <div
                      style={{
                        padding: '10px 14px',
                        borderRadius: 10,
                        background: 'rgba(234, 179, 8, 0.22)',
                        border: '2px solid rgba(250, 204, 21, 0.7)',
                        color: '#fef08a',
                        fontWeight: 800,
                        fontSize: '0.98rem'
                      }}
                    >
                      NOTE / ALLERGY: {order.kitchen_note}
                    </div>
                  )}

                  {/* Big Readable Order Items */}
                  <ul
                    style={{
                      listStyle: 'none',
                      padding: 0,
                      margin: 0,
                      display: 'flex',
                      flexDirection: 'column',
                      gap: 10,
                      flex: 1
                    }}
                  >
                    {order.items.map((item, idx) => {
                      const isVoided = Boolean(item.voidedAt);
                      const localizedAddons = item.addonsSummary
                        ? item.addonsSummary
                            .split(',')
                            .map(part => {
                              const trimmed = part.trim();
                              const m = /^(.+?)\s*\((\d+g)\)$/.exec(trimmed);
                              if (!m) return localizeAddonName(trimmed, lang);
                              return `${localizeAddonName(m[1], lang)} (${m[2]})`;
                            })
                            .join(', ')
                        : '';
                      return (
                        <li
                          key={idx}
                          style={{
                            paddingBottom: 10,
                            borderBottom: '1px solid rgba(255,255,255,0.08)',
                            textDecoration: isVoided ? 'line-through' : 'none',
                            opacity: isVoided ? 0.45 : 1
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'baseline', gap: 10 }}>
                            <span
                              style={{
                                minWidth: 34,
                                fontSize: '1.35rem',
                                fontWeight: 900,
                                color: '#f3d9a4',
                                fontVariantNumeric: 'tabular-nums'
                              }}
                            >
                              {item.quantity}×
                            </span>
                            <div style={{ flex: 1 }}>
                              <div style={{ fontSize: '1.22rem', fontWeight: 700, lineHeight: 1.25 }}>
                                {localizeVariantName({ name: item.name, name_tr: '' }, lang)}
                                {isVoided && (
                                  <span className="badge red" style={{ marginLeft: 8, fontSize: '0.7rem' }}>
                                    {item.voidType === 'comp' ? 'COMPED' : 'VOIDED'}
                                  </span>
                                )}
                              </div>
                              <div className="muted" style={{ fontSize: '0.88rem', marginTop: 2 }}>
                                {localizeSize(item.size, lang)}
                                {item.craftBase ? ' · Craft' : ''}
                              </div>
                              {localizedAddons && (
                                <div style={{ fontSize: '0.92rem', color: '#fde68a', marginTop: 4, fontWeight: 600 }}>
                                  + {localizedAddons}
                                </div>
                              )}
                            </div>
                          </div>
                        </li>
                      );
                    })}
                  </ul>

                  {/* Touch-Friendly Chef Action Buttons */}
                  <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap', marginTop: 'auto', paddingTop: 4 }}>
                    <button
                      type="button"
                      className="ghost-btn"
                      onClick={() => printKitchenTicket(order)}
                      style={{ padding: '10px 14px' }}
                    >
                      Print ticket
                    </button>
                    {isHeld && (
                      <button
                        type="button"
                        className="ghost-btn"
                        disabled={busyId === order.id}
                        onClick={() => void fireOrder(order.id)}
                        style={{ padding: '10px 14px', borderColor: 'rgba(251, 191, 36, 0.5)', color: '#fde68a' }}
                      >
                        Fire course
                      </button>
                    )}
                    {!isReady ? (
                      <button
                        type="button"
                        disabled={busyId === order.id}
                        onClick={() => void trigger(order.id, isStarted ? 'ready' : 'start')}
                        style={{
                          flex: 1,
                          minHeight: 46,
                          fontSize: '1.02rem',
                          fontWeight: 800,
                          background: isStarted ? '#059669' : '#d4af63',
                          color: isStarted ? '#ffffff' : '#120e09',
                          border: 'none'
                        }}
                      >
                        {isStarted ? 'Mark ready' : 'Start preparation'}
                      </button>
                    ) : (
                      <span className="badge green" style={{ flex: 1, justifyContent: 'center', padding: '10px 14px', fontSize: '0.95rem' }}>
                        Ready ({order.completion_status?.replace('_', ' ') ?? 'done'})
                      </span>
                    )}
                  </div>
                </article>
              );
            })}
          </div>
        )}
      </main>
    </div>
  );
}

export function ChefDisplayPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  const [token, setToken] = useState<string>(() => getStoredStaffToken('kitchen'));
  const [user, setUser] = useState<StaffUser | null>(null);
  const [checked, setChecked] = useState<boolean>(() => !getStoredStaffToken('kitchen'));
  const [reconnectError, setReconnectError] = useState('');
  const [retryTick, setRetryTick] = useState(0);

  useEffect(() => {
    if (!token) {
      setReconnectError('');
      setChecked(true);
      return;
    }
    let active = true;
    let retryTimer: ReturnType<typeof setTimeout> | null = null;
    const delays = [2000, 4000, 6000];

    async function verifySession(attempt: number) {
      setChecked(false);
      setReconnectError('');
      try {
        const res = await apiFetch<{ user: StaffUser }>('/api/staff/me', { token });
        if (!active) return;
        setUser(res.user);
        setReconnectError('');
        setChecked(true);
      } catch (err) {
        if (!active) return;
        if (err instanceof ApiError && err.status === 401) {
          setStoredStaffToken('', 'kitchen');
          setToken('');
          setUser(null);
          setReconnectError('');
          setChecked(true);
          return;
        }
        if (attempt < delays.length) {
          retryTimer = setTimeout(() => {
            if (active) void verifySession(attempt + 1);
          }, delays[attempt]);
          return;
        }
        setReconnectError(
          err instanceof Error && err.message
            ? err.message
            : 'Unable to reach the server. Your session is still saved.'
        );
        setChecked(true);
      }
    }

    void verifySession(0);
    return () => {
      active = false;
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [token, retryTick]);

  if (!checked) {
    return (
      <main className="customer">
        <article className="status-card">
          <p className="eyebrow">DINECRAFT</p>
          <h2>Loading...</h2>
        </article>
      </main>
    );
  }

  if (reconnectError && token) {
    return (
      <main className="customer">
        <article className="status-card">
          <p className="eyebrow">RECONNECTING</p>
          <h2>Server is waking up — your session is still saved</h2>
          <p className="muted" style={{ marginTop: 8 }}>{reconnectError}</p>
          <div className="inline-actions" style={{ marginTop: 14, justifyContent: 'center' }}>
            <button type="button" onClick={() => setRetryTick(t => t + 1)}>
              Retry connection
            </button>
            <button
              type="button"
              className="ghost-btn"
              onClick={() => {
                setStoredStaffToken('', 'kitchen');
                setToken('');
                setUser(null);
                setReconnectError('');
              }}
            >
              Sign out
            </button>
          </div>
        </article>
      </main>
    );
  }

  if (token && user && user.role === 'kitchen') {
    return <ChefKdsBoard token={token} onNavigate={onNavigate} />;
  }

  return (
    <StaffLayout
      requiredRole="kitchen"
      title="Chef Order Display"
      subtitle="Full-screen live order monitor for chefs."
      onNavigate={onNavigate}
    >
      {({ token: authToken }) => <ChefKdsBoard token={authToken} onNavigate={onNavigate} />}
    </StaffLayout>
  );
}
