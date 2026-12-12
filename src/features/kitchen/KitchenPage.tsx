import { useCallback, useEffect, useMemo, useState } from 'react';
import { io } from 'socket.io-client';
import { apiFetch } from '../../shared/api';
import { formatTime, timing } from '../../shared/format';
import type { AvailabilityOverview, KitchenOrder } from '../../shared/types';
import { StaffLayout } from '../staff/StaffLayout';

function KitchenConsole({ token }: { token: string }) {
  const [tab, setTab] = useState<'queue' | 'stock'>('queue');
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [availability, setAvailability] = useState<AvailabilityOverview | null>(null);
  const [stockFilter, setStockFilter] = useState<'all' | 'out' | 'main' | 'craft' | 'addons'>('all');
  const [stockSearch, setStockSearch] = useState('');
  const [customQty, setCustomQty] = useState<Record<number, string>>({});
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);

  const loadOrders = useCallback(async () => {
    setError('');
    try {
      const [rows, avail] = await Promise.all([
        apiFetch<KitchenOrder[]>('/api/kitchen/orders', { token }),
        apiFetch<AvailabilityOverview>('/api/staff/availability', { token }).catch(() => null)
      ]);
      setOrders(rows);
      if (avail) setAvailability(avail);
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
    setNotice('');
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

  async function setVariantStock(id: number, label: string, inStock: boolean, stock?: number, applyToDish = false) {
    setBusyId(`var-${id}`);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/staff/availability/variant/${id}`, {
        method: 'PATCH',
        token,
        body: { inStock, stock, applyToDish }
      });
      setNotice(
        inStock
          ? `Restocked "${label}" (${stock ?? 20} portions).`
          : `Marked "${label}"${applyToDish ? ' (all sizes)' : ''} as Out of Stock.`
      );
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update dish availability.');
    } finally {
      setBusyId(null);
    }
  }

  async function toggleAddonStock(id: number, name: string, active: boolean) {
    setBusyId(`addon-${id}`);
    setError('');
    setNotice('');
    try {
      await apiFetch<void>(`/api/staff/availability/addon/${id}`, {
        method: 'PATCH',
        token,
        body: { active }
      });
      setNotice(active ? `"${name}" is back available.` : `Marked "${name}" as Out of Stock.`);
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update ingredient.');
    } finally {
      setBusyId(null);
    }
  }

  const outVariantsCount = useMemo(
    () => (availability?.variants ?? []).filter(v => v.stock <= 0 || !v.active).length,
    [availability]
  );
  const outAddonsCount = useMemo(
    () => (availability?.addons ?? []).filter(a => !a.active).length,
    [availability]
  );
  const totalOutCount = outVariantsCount + outAddonsCount;

  const sizeCountsByKey = useMemo(() => {
    const map = new Map<string, number>();
    for (const v of availability?.variants ?? []) {
      map.set(v.item_key, (map.get(v.item_key) ?? 0) + 1);
    }
    return map;
  }, [availability]);

  const filteredVariants = useMemo(() => {
    if (stockFilter === 'addons') return [];
    const q = stockSearch.trim().toLowerCase();
    return (availability?.variants ?? []).filter(v => {
      if (stockFilter === 'out' && v.stock > 0 && v.active) return false;
      if (stockFilter === 'main' && v.craft_base) return false;
      if (stockFilter === 'craft' && !v.craft_base) return false;
      if (q && !v.name.toLowerCase().includes(q) && !v.category.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [availability, stockFilter, stockSearch]);

  const filteredAddons = useMemo(() => {
    if (stockFilter === 'main' || stockFilter === 'craft') return [];
    const q = stockSearch.trim().toLowerCase();
    return (availability?.addons ?? []).filter(a => {
      if (stockFilter === 'out' && a.active) return false;
      if (q && !a.name.toLowerCase().includes(q)) return false;
      return true;
    });
  }, [availability, stockFilter, stockSearch]);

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
      {notice && (
        <div className="notice-banner" role="status">
          <span>{notice}</span>
          <button type="button" className="ghost-light-btn" onClick={() => setNotice('')}>
            Dismiss
          </button>
        </div>
      )}

      <div className="subnav" role="tablist">
        <button type="button" aria-pressed={tab === 'queue'} onClick={() => setTab('queue')}>
          Orders Queue ({orders.length})
        </button>
        <button type="button" aria-pressed={tab === 'stock'} onClick={() => setTab('stock')}>
          Plates &amp; Meals Stock {totalOutCount > 0 ? `(${totalOutCount} Out)` : ''}
        </button>
      </div>

      {tab === 'queue' ? (
        orders.length === 0 ? (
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
        )
      ) : (
        <div className="stack">
          <article className="panel-card">
            <div className="catalog-head">
              <div>
                <p className="eyebrow">KITCHEN AVAILABILITY CONTROL</p>
                <h2>Mark Plates, Craft Bases &amp; Ingredients Out of Stock</h2>
              </div>
              <input
                type="text"
                placeholder="Search dish or ingredient..."
                value={stockSearch}
                onChange={e => setStockSearch(e.target.value)}
              />
            </div>

            <div className="catalog-filters">
              <button type="button" aria-pressed={stockFilter === 'all'} onClick={() => setStockFilter('all')}>
                All Items
              </button>
              <button type="button" aria-pressed={stockFilter === 'out'} onClick={() => setStockFilter('out')}>
                Out of Stock ({totalOutCount})
              </button>
              <button type="button" aria-pressed={stockFilter === 'main'} onClick={() => setStockFilter('main')}>
                Main Menu Plates
              </button>
              <button type="button" aria-pressed={stockFilter === 'craft'} onClick={() => setStockFilter('craft')}>
                Craft Bases
              </button>
              <button type="button" aria-pressed={stockFilter === 'addons'} onClick={() => setStockFilter('addons')}>
                Craft Ingredients
              </button>
            </div>

            {filteredVariants.length > 0 && (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Plate / Meal</th>
                      <th>Category</th>
                      <th>Size</th>
                      <th>Kitchen Stock</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredVariants.map(v => {
                      const isOut = v.stock <= 0 || !v.active;
                      const multiSize = (sizeCountsByKey.get(v.item_key) ?? 1) > 1;
                      const rowBusy = busyId === `var-${v.id}`;
                      return (
                        <tr key={v.id}>
                          <td>
                            <strong>{v.name}</strong>
                            {v.craft_base && <span className="muted small"> · Craft</span>}
                          </td>
                          <td>{v.category}</td>
                          <td>{v.size}</td>
                          <td>
                            {isOut ? (
                              <span className="badge red">Out of Stock</span>
                            ) : (
                              <span className="badge green">{v.stock} portions</span>
                            )}
                          </td>
                          <td>
                            <div className="inline-actions">
                              {isOut ? (
                                <button
                                  type="button"
                                  disabled={rowBusy}
                                  onClick={() => void setVariantStock(v.id, `${v.name} (${v.size})`, true, Number(customQty[v.id] ?? 20) || 20)}
                                >
                                  Restock
                                </button>
                              ) : (
                                <button
                                  type="button"
                                  className="danger-btn"
                                  disabled={rowBusy}
                                  onClick={() => void setVariantStock(v.id, `${v.name} (${v.size})`, false)}
                                >
                                  Mark Out of Stock
                                </button>
                              )}
                              {multiSize && !isOut && (
                                <button
                                  type="button"
                                  className="ghost-btn"
                                  disabled={rowBusy}
                                  onClick={() => void setVariantStock(v.id, v.name, false, 0, true)}
                                >
                                  Out All Sizes
                                </button>
                              )}
                              <input
                                type="number"
                                min="0"
                                max="1000"
                                style={{ width: 76 }}
                                value={customQty[v.id] ?? String(v.stock)}
                                onChange={e => setCustomQty(prev => ({ ...prev, [v.id]: e.target.value }))}
                              />
                              <button
                                type="button"
                                className="ghost-btn"
                                disabled={rowBusy}
                                onClick={() => {
                                  const q = Math.max(0, Math.round(Number(customQty[v.id] ?? v.stock)));
                                  void setVariantStock(v.id, `${v.name} (${v.size})`, q > 0, q);
                                }}
                              >
                                Set
                              </button>
                            </div>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}

            {filteredAddons.length > 0 && (
              <div className="table-wrap" style={{ marginTop: filteredVariants.length > 0 ? 18 : 0 }}>
                <table>
                  <thead>
                    <tr>
                      <th>Craft Ingredient</th>
                      <th>Section</th>
                      <th>Availability</th>
                      <th>Action</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredAddons.map(a => {
                      const rowBusy = busyId === `addon-${a.id}`;
                      return (
                        <tr key={a.id}>
                          <td>
                            <strong>{a.name}</strong>
                          </td>
                          <td>{a.section ?? 'extra'}</td>
                          <td>
                            {a.active ? (
                              <span className="badge green">Available</span>
                            ) : (
                              <span className="badge red">Out of Stock</span>
                            )}
                          </td>
                          <td>
                            <button
                              type="button"
                              className={a.active ? 'danger-btn' : ''}
                              disabled={rowBusy}
                              onClick={() => void toggleAddonStock(a.id, a.name, !a.active)}
                            >
                              {a.active ? 'Mark Out of Stock' : 'Make Available'}
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </article>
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
      subtitle="Deduct stock on start, track batch countdowns, and mark plates or ingredients out of stock."
      onNavigate={onNavigate}
    >
      {({ token }) => <KitchenConsole token={token} />}
    </StaffLayout>
  );
}
