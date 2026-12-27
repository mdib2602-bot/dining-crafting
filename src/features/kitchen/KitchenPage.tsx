import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { io } from 'socket.io-client';
import { apiFetch } from '../../shared/api';
import { formatDateTime, money, timing } from '../../shared/format';
import { printKitchenTicket } from '../../shared/print';
import type { AvailabilityOverview, KitchenOrder, KitchenSuppliesOverview, KitchenSupply, WasteAuditRow, WasteCategory } from '../../shared/types';
import { SocketStatusPill } from '../staff/SocketStatusPill';
import { StaffLayout } from '../staff/StaffLayout';

const WASTE_REASON_OPTIONS: { value: WasteCategory; label: string }[] = [
  { value: 'spoiled', label: 'Spoiled / Expired' },
  { value: 'overcooked', label: 'Burned / Overcooked' },
  { value: 'dropped', label: 'Dropped / Spill' },
  { value: 'guest_return', label: 'Guest Return' },
  { value: 'prep_trim', label: 'Prep Trim' },
  { value: 'end_of_day', label: 'End-of-Day Leftover' },
  { value: 'other', label: 'Other' }
];

type StationFilter = 'all' | 'oven' | 'grill' | 'cold' | 'bar';

function itemMatchesStation(item: KitchenOrder['items'][number], station: StationFilter): boolean {
  if (station === 'all') return true;
  const name = item.name.toLowerCase();
  if (station === 'bar') return /cola|sprite|fanta|gazoz|pellegrino|lemonade|tea|juice|cooler|drink|water/.test(name);
  if (station === 'oven') return /pizza|pide|flatbread|focaccia|lahmacun|kunefe/.test(name) || item.craftBase === 'pizza' || item.craftBase === 'pide-flatbread';
  if (station === 'cold') return /salad|burrata|baba|carpaccio|hummus|tiramisu|cheesecake|brulee|baklava|fondant/.test(name) || item.craftBase === 'salad-bowl';
  return !itemMatchesStation(item, 'bar') && !itemMatchesStation(item, 'cold') && !itemMatchesStation(item, 'oven');
}

function playNewOrderChime() {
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
      gain.gain.setValueAtTime(0.08, nowT + start);
      gain.gain.exponentialRampToValueAtTime(0.001, nowT + start + dur);
      osc.connect(gain);
      gain.connect(ctx.destination);
      osc.start(nowT + start);
      osc.stop(nowT + start + dur);
    };
    beep(660, 0, 0.16);
    beep(880, 0.16, 0.24);
  } catch {
    // ignore autoplay restriction
  }
}

function KitchenConsole({ token, onNavigate }: { token: string; onNavigate: (path: string) => void }) {
  const [tab, setTab] = useState<'queue' | 'stock' | 'storage' | 'waste'>('queue');
  const [station, setStation] = useState<StationFilter>('all');
  const [soundEnabled, setSoundEnabled] = useState(true);
  const seenOrderIdsRef = useRef<Set<string> | null>(null);
  const [orders, setOrders] = useState<KitchenOrder[]>([]);
  const [availability, setAvailability] = useState<AvailabilityOverview | null>(null);
  const [suppliesData, setSuppliesData] = useState<KitchenSuppliesOverview | null>(null);
  const [wasteLog, setWasteLog] = useState<WasteAuditRow[]>([]);
  const [wasteDishId, setWasteDishId] = useState('');
  const [wasteDishSearch, setWasteDishSearch] = useState('');
  const [wasteDishQty, setWasteDishQty] = useState('1');
  const [wasteDishCat, setWasteDishCat] = useState<WasteCategory>('overcooked');
  const [wasteDishNote, setWasteDishNote] = useState('');
  const [wasteDishRemade, setWasteDishRemade] = useState(false);
  const [wasteSupId, setWasteSupId] = useState('');
  const [wasteSupQty, setWasteSupQty] = useState('1');
  const [wasteSupCat, setWasteSupCat] = useState<WasteCategory>('spoiled');
  const [wasteSupNote, setWasteSupNote] = useState('');
  const [wasteSupDeduct, setWasteSupDeduct] = useState(true);
  const [stockFilter, setStockFilter] = useState<'all' | 'out' | 'main' | 'craft' | 'addons'>('all');
  const [stockSearch, setStockSearch] = useState('');
  const [supplySearch, setSupplySearch] = useState('');
  const [supplyTypeFilter, setSupplyTypeFilter] = useState('all');
  const [takeQty, setTakeQty] = useState<Record<string, string>>({});
  const [takeReason, setTakeReason] = useState<Record<string, string>>({});
  const [customQty, setCustomQty] = useState<Record<number, string>>({});
  const [now, setNow] = useState(Date.now());
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');
  const [busyId, setBusyId] = useState<string | null>(null);
  const [socketConnected, setSocketConnected] = useState(false);

  const loadOrders = useCallback(async () => {
    setError('');
    try {
      const [rows, avail, supplies, wRows] = await Promise.all([
        apiFetch<KitchenOrder[]>('/api/kitchen/orders', { token }),
        apiFetch<AvailabilityOverview>('/api/staff/availability', { token }).catch(() => null),
        apiFetch<KitchenSuppliesOverview>('/api/kitchen/supplies', { token }).catch(() => null),
        apiFetch<WasteAuditRow[]>('/api/kitchen/waste', { token }).catch(() => null)
      ]);
      setOrders(rows);
      const nextIds = new Set(rows.map(r => String(r.id)));
      if (seenOrderIdsRef.current !== null && soundEnabled) {
        const hasNew = rows.some(r => !r.ready_at && !seenOrderIdsRef.current!.has(String(r.id)));
        if (hasNew) playNewOrderChime();
      }
      seenOrderIdsRef.current = nextIds;
      if (avail) {
        setAvailability(avail);
        if (avail.variants.length > 0) setWasteDishId(prev => prev || String(avail.variants[0].id));
      }
      if (supplies) {
        setSuppliesData(supplies);
        if (supplies.supplies.length > 0) setWasteSupId(prev => prev || supplies.supplies[0].id);
      }
      if (wRows) setWasteLog(wRows);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load kitchen queue.');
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

  const hasActiveKitchenTimer =
    tab === 'queue' && orders.some(o => o.started_at && !o.ready_at);

  useEffect(() => {
    if (!hasActiveKitchenTimer) return;
    setNow(Date.now());
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, [hasActiveKitchenTimer]);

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

  async function fireOrder(orderId: string) {
    setBusyId(orderId);
    setError('');
    try {
      await apiFetch<void>(`/api/staff/orders/${orderId}/fire`, { method: 'POST', token });
      setNotice(`Fired order #${orderId} for immediate prep.`);
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not fire course.');
    } finally {
      setBusyId(null);
    }
  }

  async function reportWaste(sourceType: 'dish' | 'supply') {
    const itemId = sourceType === 'dish' ? wasteDishId : wasteSupId;
    const qty = Number(sourceType === 'dish' ? wasteDishQty : wasteSupQty);
    if (!itemId || !Number.isFinite(qty) || qty <= 0) {
      setError('Select an item and enter a positive waste quantity.');
      return;
    }
    setBusyId(`waste-${sourceType}`);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ itemName: string; quantity: number; costMinor: number }>('/api/kitchen/waste', {
        method: 'POST',
        token,
        body: {
          sourceType,
          itemId,
          quantity: qty,
          wasteCategory: sourceType === 'dish' ? wasteDishCat : wasteSupCat,
          reason: (sourceType === 'dish' ? wasteDishNote : wasteSupNote).trim(),
          deductKitchenStock: sourceType === 'dish',
          deductRecipeSupplies: sourceType === 'dish' ? wasteDishRemade : false,
          deductFromStorage: sourceType === 'supply' ? wasteSupDeduct : false
        }
      });
      setNotice(`Reported waste: ${res.quantity}× ${res.itemName} (Est. loss ${money(res.costMinor)}). Administration notified.`);
      if (sourceType === 'dish') {
        setWasteDishQty('1');
        setWasteDishNote('');
        setWasteDishRemade(false);
      } else {
        setWasteSupQty('1');
        setWasteSupNote('');
      }
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not report food waste.');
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

  async function reportTakeFromStorage(supply: KitchenSupply) {
    const qty = Number(takeQty[supply.id] ?? '');
    if (!Number.isFinite(qty) || qty <= 0) {
      setError(`Enter a valid quantity of ${supply.name} to take.`);
      return;
    }
    setBusyId(`take-${supply.id}`);
    setError('');
    setNotice('');
    try {
      const res = await apiFetch<{ remainingQuantity: number }>(`/api/kitchen/supplies/${supply.id}/take`, {
        method: 'POST',
        token,
        body: {
          quantity: qty,
          reason: takeReason[supply.id] ?? ''
        }
      });
      setNotice(
        `Reported ${qty} ${supply.unit} of "${supply.name}" taken — Administration notified (${res.remainingQuantity} ${supply.unit} left in storage).`
      );
      setTakeQty(prev => ({ ...prev, [supply.id]: '' }));
      setTakeReason(prev => ({ ...prev, [supply.id]: '' }));
      await loadOrders();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not report stock usage.');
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

  const supplyTypes = useMemo(() => {
    const set = new Set<string>();
    for (const s of suppliesData?.supplies ?? []) {
      if (s.product_type) set.add(s.product_type);
    }
    return Array.from(set);
  }, [suppliesData]);

  const filteredSupplies = useMemo(() => {
    const q = supplySearch.trim().toLowerCase();
    return (suppliesData?.supplies ?? []).filter(s => {
      if (supplyTypeFilter !== 'all' && s.product_type !== supplyTypeFilter) return false;
      if (q && !s.name.toLowerCase().includes(q) && !s.product_type.toLowerCase().includes(q) && !s.sku.toLowerCase().includes(q)) {
        return false;
      }
      return true;
    });
  }, [suppliesData, supplyTypeFilter, supplySearch]);

  const lowSupplies = useMemo(
    () => (suppliesData?.supplies ?? []).filter(s => s.storage_quantity <= s.reorder_level),
    [suppliesData]
  );

  const visibleOrders = useMemo(
    () =>
      orders.filter(o =>
        station === 'all' ? true : o.items.some(item => itemMatchesStation(item, station))
      ),
    [orders, station]
  );

  const allDayCounts = useMemo(() => {
    const map = new Map<string, number>();
    for (const o of visibleOrders) {
      if (o.ready_at) continue;
      for (const item of o.items) {
        if (station !== 'all' && !itemMatchesStation(item, station)) continue;
        const label = `${item.name} (${item.size})`;
        map.set(label, (map.get(label) ?? 0) + item.quantity);
      }
    }
    return [...map.entries()].sort((a, b) => b[1] - a[1]).slice(0, 12);
  }, [visibleOrders, station]);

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
        <button type="button" aria-pressed={tab === 'storage'} onClick={() => setTab('storage')}>
          Take from Storage ({suppliesData?.supplies.length ?? 0})
        </button>
        <button type="button" aria-pressed={tab === 'waste'} onClick={() => setTab('waste')}>
          Food Waste {wasteLog.filter(w => !w.acknowledgedAt).length > 0 ? `(${wasteLog.filter(w => !w.acknowledgedAt).length})` : ''}
        </button>
        <div style={{ marginLeft: 'auto', display: 'flex', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
          <button
            type="button"
            className="ghost-btn"
            onClick={() => onNavigate('/kitchen/display')}
            title="Switch to full-screen orders-only monitor for chefs"
          >
            Chef Screen
          </button>
          <a
            href="/kitchen/display"
            target="_blank"
            rel="noreferrer"
            className="ghost-btn"
            style={{ textDecoration: 'none', display: 'inline-flex', alignItems: 'center' }}
            title="Open orders-only Chef Display on a second monitor"
          >
            Open 2nd Screen ↗
          </a>
          <SocketStatusPill connected={socketConnected} />
          <button
            type="button"
            className="ghost-btn"
            onClick={() => {
              const next = !soundEnabled;
              setSoundEnabled(next);
              if (next) playNewOrderChime();
            }}
          >
            {soundEnabled ? 'Sound On' : 'Sound Muted'}
          </button>
        </div>
      </div>

      {tab === 'queue' ? (
        <div className="stack">
          {lowSupplies.length > 0 && (
            <div className="error-banner" role="status" style={{ borderColor: 'rgba(229, 175, 82, 0.55)', background: 'rgba(201, 164, 92, 0.14)', color: '#f3d9a4' }}>
              <span>
                <strong>Low raw supplies ({lowSupplies.length}):</strong>{' '}
                {lowSupplies.slice(0, 4).map(s => `${s.name} (${s.storage_quantity} ${s.unit})`).join(', ')}
                {lowSupplies.length > 4 ? ` +${lowSupplies.length - 4} more` : ''}
              </span>
              <button type="button" className="retry-btn" onClick={() => setTab('stock')}>
                Manage Stock
              </button>
            </div>
          )}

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
            <article className="panel-card" style={{ padding: '14px 18px' }}>
              <p className="eyebrow" style={{ marginBottom: 8 }}>
                ALL-DAY BATCH SUMMARY (ACTIVE TICKETS)
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {allDayCounts.map(([label, qty]) => (
                  <span key={label} className="badge yellow">
                    {qty}× {label}
                  </span>
                ))}
              </div>
            </article>
          )}

          {visibleOrders.length === 0 ? (
            <article className="status-card">
              <h2>No orders in this station queue</h2>
              <p className="muted">New customer table orders appear here automatically.</p>
            </article>
          ) : (
            <div className="staff-grid">
              {visibleOrders.map(order => {
                const state = timing(order, now);
                return (
                  <article key={order.id} className="ticket-card">
                    <div className="ticket-head">
                      <p className="eyebrow">
                        {order.label} · ORDER #{order.id}
                      </p>
                      <span className="muted small">Placed {formatDateTime(order.placed_at)}</span>
                    </div>

                    <div className="ticket">
                      <span className={`badge ${state.tone}`}>{state.label}</span>
                      {order.held_until_fired && !order.ready_at && (
                        <span className="badge yellow">HELD · {(order.course ?? 'course').toUpperCase()}</span>
                      )}
                      <strong>{state.clock}</strong>
                    </div>

                    {order.kitchen_note && (
                      <div
                        className="small"
                        style={{
                          padding: '8px 12px',
                          borderRadius: 10,
                          background: 'rgba(235, 179, 5, 0.16)',
                          border: '1px solid rgba(235, 179, 5, 0.5)',
                          color: '#fde68a',
                          fontWeight: 700
                        }}
                      >
                        NOTE / ALLERGY: {order.kitchen_note}
                      </div>
                    )}

                    <ul className="compact-list">
                    {order.items.map((item, idx) => {
                      const batches = item.capacity && item.capacity > 0 ? Math.ceil(item.quantity / item.capacity) : 1;
                      const itemDuration = item.durationMinutes != null ? batches * item.durationMinutes : null;
                      return (
                        <li key={idx} style={item.voidedAt ? { textDecoration: 'line-through', opacity: 0.55 } : undefined}>
                          <strong>
                            {item.quantity} × {item.name}
                          </strong>{' '}
                          ({item.size})
                          {item.voidedAt && (
                            <>
                              {' '}
                              <span className="badge red">
                                {item.voidType === 'comp' ? 'COMPED' : 'VOIDED'}
                              </span>
                            </>
                          )}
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

                  <div className="ticket-footer" style={{ flexWrap: 'wrap', gap: 8 }}>
                    <span className="muted small">Total duration: {order.estimate_minutes} min</span>
                    <div className="inline-actions">
                      <button type="button" className="ghost-btn" onClick={() => printKitchenTicket(order)}>
                        Print ticket
                      </button>
                      {order.held_until_fired && !order.ready_at && (
                        <button type="button" className="ghost-btn" disabled={busyId === order.id} onClick={() => void fireOrder(order.id)}>
                          Fire course
                        </button>
                      )}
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
                  </div>
                </article>
              );
            })}
          </div>
          )}
        </div>
      ) : tab === 'stock' ? (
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
      ) : tab === 'storage' ? (
        <div className="stack">
          <article className="panel-card">
            <div className="catalog-head">
              <div>
                <p className="eyebrow">RAW SUPPLIES &amp; INGREDIENTS</p>
                <h2>Take from Storage &amp; Inform Administration</h2>
              </div>
              <input
                type="text"
                placeholder="Search tomatoes, chicken, oil..."
                value={supplySearch}
                onChange={e => setSupplySearch(e.target.value)}
              />
            </div>

            <div className="catalog-filters">
              <button
                type="button"
                aria-pressed={supplyTypeFilter === 'all'}
                onClick={() => setSupplyTypeFilter('all')}
              >
                All Types ({suppliesData?.supplies.length ?? 0})
              </button>
              {supplyTypes.map(pt => (
                <button
                  key={pt}
                  type="button"
                  aria-pressed={supplyTypeFilter === pt}
                  onClick={() => setSupplyTypeFilter(pt)}
                >
                  {pt}
                </button>
              ))}
            </div>

            {filteredSupplies.length === 0 ? (
              <p className="muted small">No storage products match your filter.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Product</th>
                      <th>Category</th>
                      <th>Available in Storage</th>
                      <th>Take Amount &amp; Notify Administration</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredSupplies.map(s => {
                      const low = s.storage_quantity <= s.reorder_level;
                      const rowBusy = busyId === `take-${s.id}`;
                      return (
                        <tr key={s.id}>
                          <td>
                            <strong>{s.name}</strong>
                            <div className="muted small">
                              <code>{s.sku}</code>
                            </div>
                          </td>
                          <td>{s.product_type}</td>
                          <td>
                            <strong>
                              {s.storage_quantity} {s.unit}
                            </strong>{' '}
                            {low && <span className="badge red">Low</span>}
                          </td>
                          <td>
                            <div className="movement-controls">
                              <input
                                type="number"
                                step="any"
                                min="0.01"
                                max={Math.max(s.storage_quantity, 0.01)}
                                placeholder={`Qty (${s.unit})`}
                                style={{ width: 96 }}
                                value={takeQty[s.id] ?? ''}
                                onChange={e => setTakeQty(prev => ({ ...prev, [s.id]: e.target.value }))}
                              />
                              <input
                                type="text"
                                placeholder="Note (e.g. Morning prep)"
                                value={takeReason[s.id] ?? ''}
                                onChange={e => setTakeReason(prev => ({ ...prev, [s.id]: e.target.value }))}
                              />
                              <button
                                type="button"
                                disabled={rowBusy || s.storage_quantity <= 0}
                                onClick={() => void reportTakeFromStorage(s)}
                              >
                                {rowBusy ? 'Sending...' : 'Take & Notify Admin'}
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
          </article>

          {(suppliesData?.recentTakes.length ?? 0) > 0 && (
            <article className="panel-card">
              <p className="eyebrow">SENT TO ADMINISTRATION</p>
              <h2>Recent storage withdrawals by kitchen</h2>
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date &amp; Time</th>
                      <th>Product</th>
                      <th>Taken</th>
                      <th>Note</th>
                      <th>By</th>
                      <th>Admin Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {suppliesData!.recentTakes.map(t => (
                      <tr key={t.id}>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(t.created_at)}</td>
                        <td>
                          <strong>{t.item_name}</strong>
                        </td>
                        <td>
                          <strong>
                            {t.quantity_taken} {t.unit}
                          </strong>
                        </td>
                        <td>{t.reason}</td>
                        <td>{t.performed_by}</td>
                        <td>
                          {t.acknowledged_at ? (
                            <>
                              <span className="badge green">Seen by Admin</span>
                              <div className="muted small" style={{ whiteSpace: 'nowrap', marginTop: 2 }}>
                                {formatDateTime(t.acknowledged_at)}
                              </div>
                            </>
                          ) : (
                            <span className="badge yellow">Notified · Pending</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            </article>
          )}
        </div>
      ) : tab === 'waste' ? (
        <div className="stack">
          <div className="staff-grid">
            <article className="panel-card">
              <p className="eyebrow">COOKED DISH / PLATE WASTE</p>
              <h2>Report Wasted Plate</h2>
              <p className="muted small" style={{ marginBottom: 10 }}>
                Use when a prepared dish is burned, dropped, or returned by a guest. Loss is automatically sent to Administration P&amp;L.
              </p>
              <div className="stack" style={{ gap: 10 }}>
                <input
                  type="search"
                  placeholder="Search dish name..."
                  value={wasteDishSearch}
                  onChange={e => setWasteDishSearch(e.target.value)}
                />
                <select value={wasteDishId} onChange={e => setWasteDishId(e.target.value)}>
                  {(availability?.variants ?? [])
                    .filter(v => {
                      const q = wasteDishSearch.trim().toLowerCase();
                      return !q || v.name.toLowerCase().includes(q) || v.category.toLowerCase().includes(q);
                    })
                    .slice(0, 80)
                    .map(v => (
                      <option key={v.id} value={String(v.id)}>
                        {v.name} ({v.size}) — stock {v.stock}
                      </option>
                    ))}
                </select>
                <div className="form-inline" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <input
                    type="number"
                    min="1"
                    max="200"
                    step="1"
                    style={{ width: 90 }}
                    value={wasteDishQty}
                    onChange={e => setWasteDishQty(e.target.value)}
                    placeholder="Qty"
                  />
                  <select value={wasteDishCat} onChange={e => setWasteDishCat(e.target.value as WasteCategory)}>
                    {WASTE_REASON_OPTIONS.map(o => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  maxLength={140}
                  placeholder="Note (e.g. dropped at pass, guest wanted well-done)"
                  value={wasteDishNote}
                  onChange={e => setWasteDishNote(e.target.value)}
                />
                <label className="check-pill">
                  <input
                    type="checkbox"
                    checked={wasteDishRemade}
                    onChange={e => setWasteDishRemade(e.target.checked)}
                  />
                  <span>Also deduct raw recipe supplies (plate was remade)</span>
                </label>
                <button
                  type="button"
                  className="danger-btn"
                  disabled={busyId === 'waste-dish'}
                  onClick={() => void reportWaste('dish')}
                >
                  {busyId === 'waste-dish' ? 'Sending...' : 'Log Dish Waste & Notify Admin'}
                </button>
              </div>
            </article>

            <article className="panel-card">
              <p className="eyebrow">RAW SUPPLY WASTE</p>
              <h2>Report Spoiled / Trimmed Ingredient</h2>
              <p className="muted small" style={{ marginBottom: 10 }}>
                Use for expired meat, bruised produce, spills, or heavy prep trim. Deducts from storage and alerts Administration immediately.
              </p>
              <div className="stack" style={{ gap: 10 }}>
                <select value={wasteSupId} onChange={e => setWasteSupId(e.target.value)}>
                  {(suppliesData?.supplies ?? []).map(s => (
                    <option key={s.id} value={s.id}>
                      {s.name} ({s.storage_quantity} {s.unit} in storage)
                    </option>
                  ))}
                </select>
                <div className="form-inline" style={{ flexWrap: 'wrap', gap: 8 }}>
                  <input
                    type="number"
                    min="0.01"
                    max="10000"
                    step="any"
                    style={{ width: 110 }}
                    value={wasteSupQty}
                    onChange={e => setWasteSupQty(e.target.value)}
                    placeholder="Quantity"
                  />
                  <select value={wasteSupCat} onChange={e => setWasteSupCat(e.target.value as WasteCategory)}>
                    {WASTE_REASON_OPTIONS.map(o => (
                      <option key={o.value} value={o.value}>{o.label}</option>
                    ))}
                  </select>
                </div>
                <input
                  type="text"
                  maxLength={140}
                  placeholder="Note (e.g. expired batch, cold-room leak)"
                  value={wasteSupNote}
                  onChange={e => setWasteSupNote(e.target.value)}
                />
                <label className="check-pill">
                  <input
                    type="checkbox"
                    checked={wasteSupDeduct}
                    onChange={e => setWasteSupDeduct(e.target.checked)}
                  />
                  <span>Deduct this quantity from storage stock</span>
                </label>
                <button
                  type="button"
                  className="danger-btn"
                  disabled={busyId === 'waste-supply'}
                  onClick={() => void reportWaste('supply')}
                >
                  {busyId === 'waste-supply' ? 'Sending...' : 'Log Supply Waste & Notify Admin'}
                </button>
              </div>
            </article>
          </div>

          <article className="panel-card">
            <p className="eyebrow">SENT TO ADMINISTRATION</p>
            <h2>Recent food waste reports ({wasteLog.length})</h2>
            {wasteLog.length === 0 ? (
              <p className="muted small">No food waste reported yet.</p>
            ) : (
              <div className="table-wrap">
                <table>
                  <thead>
                    <tr>
                      <th>Date &amp; Time</th>
                      <th>Type</th>
                      <th>Item</th>
                      <th>Qty</th>
                      <th>Reason</th>
                      <th>Est. Loss</th>
                      <th>Note</th>
                      <th>Admin Status</th>
                    </tr>
                  </thead>
                  <tbody>
                    {wasteLog.map(w => (
                      <tr key={w.id}>
                        <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(w.createdAt)}</td>
                        <td>
                          <span className={`badge ${w.sourceType === 'dish' ? 'yellow' : 'red'}`}>
                            {w.sourceType === 'dish' ? 'Cooked Dish' : 'Raw Supply'}
                          </span>
                        </td>
                        <td><strong>{w.itemName}</strong></td>
                        <td>{w.quantity} {w.unit}</td>
                        <td>{WASTE_REASON_OPTIONS.find(o => o.value === w.wasteCategory)?.label ?? w.wasteCategory}</td>
                        <td>{money(w.costMinor)}</td>
                        <td>{w.reason || '—'}</td>
                        <td>
                          {w.acknowledgedAt ? (
                            <span className="badge green">Reviewed ✓</span>
                          ) : (
                            <span className="badge yellow">Pending Admin</span>
                          )}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </article>
        </div>
      ) : null}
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
      {({ token }) => <KitchenConsole token={token} onNavigate={onNavigate} />}
    </StaffLayout>
  );
}
