import { useCallback, useEffect, useState } from 'react';
import { io } from 'socket.io-client';
import { apiFetch } from '../../shared/api';
import { formatTime, timing } from '../../shared/format';
import type { KitchenOrder } from '../../shared/types';
import { StaffLayout } from '../staff/StaffLayout';

function KitchenConsole({ token }: { token: string }) {
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setError('');
    try {
      const rows = await apiFetch<KitchenOrder[]>('/api/kitchen/orders', { token });
      setOrders(rows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load kitchen queue.');
    }
  }, [token]);

  useEffect(() => {
    void loadOrders();
    const socket = io();
    socket.on('connect', () => {
      socket.emit('subscribe:staff', { token, role: 'kitchen' }, (ack: { ok: boolean; error?: string }) => {
        if (!ack?.ok) setError(ack?.error ?? 'Socket authorization failed.');
      });
      void loadOrders();
    });
    socket.on('kitchen:changed', () => {
      void loadOrders();
    });
    return () => {
      socket.disconnect();
    };
  }, [token, loadOrders]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 250);
    return () => clearInterval(timer);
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

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button type="button" className="retry-btn" onClick={() => void loadOrders()}>
            Retry
          </button>
        </div>
      )}

      {orders.length === 0 ? (
        <article className="status-card">
          <h2>No orders in the queue</h2>
          <p className="muted">New customer table orders appear here automatically.</p>
        </article>
      ) : (
        <div className="staff-grid">
          {orders.map(order => {
            const state = timing(order, now);
            return (
              <article key={order.id} className="ticket-card">
                <div className="ticket-head">
                  <p className="eyebrow">
                    {order.label} · ORDER #{order.id}
                  </p>
                  <span className="muted small">Placed {formatTime(order.placed_at)}</span>
                </div>

                <div className="ticket">
                  <span className={`badge ${state.tone}`}>{state.label}</span>
                  <strong>{state.clock}</strong>
                </div>

                <ul className="compact-list">
                  {order.items.map((item, idx) => {
                    const batches = item.capacity && item.capacity > 0 ? Math.ceil(item.quantity / item.capacity) : 1;
                    const itemDuration = item.durationMinutes != null ? batches * item.durationMinutes : null;
                    return (
                      <li key={idx}>
                        <strong>
                          {item.quantity} × {item.name}
                        </strong>{' '}
                        ({item.size})
                        {item.craftBase ? ' · Craft' : ''}
                        {item.mealGroup ? ` · ${item.mealGroup}` : ''}
                        {itemDuration != null && (
                          <span className="muted small">
                            {' '}
                            · Duration: {itemDuration} min
                            {batches > 1 ? ` (${batches}×${item.durationMinutes}m)` : ''}
                          </span>
                        )}
                        {item.stock != null && <span className="muted small"> · Stock: {item.stock}</span>}
                        {item.addonsSummary && <div className="muted small">+ {item.addonsSummary}</div>}
                      </li>
                    );
                  })}
                </ul>

                <div className="ticket-footer">
                  <span className="muted small">Total duration: {order.estimate_minutes} min</span>
                  {!order.ready_at ? (
                    <button
                      type="button"
                      disabled={busyId === order.id}
                      onClick={() => void trigger(order.id, order.started_at ? 'ready' : 'start')}
                    >
                      {order.started_at ? 'Mark ready' : 'Start preparation'}
                    </button>
                  ) : (
                    <span className="muted small">
                      Completed ({order.completion_status?.replace('_', ' ') ?? 'done'})
                    </span>
                  )}
                </div>
              </article>
            );
          })}
        </div>
      )}
    </>
  );
}

export function KitchenPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  return (
    <StaffLayout
      requiredRole="kitchen"
      title="Kitchen queue"
      subtitle="Deduct stock on start, track batch countdowns, and record early, on-time, or late completion."
      onNavigate={onNavigate}
    >
      {({ token }) => <KitchenConsole token={token} />}
    </StaffLayout>
  );
}
