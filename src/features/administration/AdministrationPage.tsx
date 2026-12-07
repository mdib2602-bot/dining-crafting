import { useCallback, useEffect, useState } from 'react';
import type { FormEvent } from 'react';
import { io } from 'socket.io-client';
import { apiFetch } from '../../shared/api';
import { formatTime, money } from '../../shared/format';
import type { AdministrationOverview, ReviewRow } from '../../shared/types';
import { StaffLayout } from '../staff/StaffLayout';

function AdministrationConsole({ token }: { token: string }) {
  const [tab, setTab] = useState<'inventory' | 'consumption' | 'pnl' | 'attendance' | 'reviews'>('inventory');
  const [data, setData] = useState<AdministrationOverview | null>(null);
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);

  // New inventory item
  const [invName, setInvName] = useState('');
  const [invSku, setInvSku] = useState('');
  const [invUnit, setInvUnit] = useState('kg');
  const [invQty, setInvQty] = useState('20');
  const [invReorder, setInvReorder] = useState('5');

  // Movement inputs per inventory row
  const [movQty, setMovQty] = useState<Record<string, string>>({});
  const [movType, setMovType] = useState<Record<string, 'restock' | 'transfer_to_kitchen' | 'waste' | 'adjustment'>>({});
  const [movReason, setMovReason] = useState<Record<string, string>>({});

  // Attendance form
  const [attStaffId, setAttStaffId] = useState('');
  const [attStatus, setAttStatus] = useState<'present' | 'late'>('present');
  const [attNotes, setAttNotes] = useState('');

  // Reviews filter
  const [reviewFilter, setReviewFilter] = useState<'all' | ReviewRow['status']>('all');

  const loadOverview = useCallback(async () => {
    setError('');
    try {
      const overview = await apiFetch<AdministrationOverview>('/api/administration/overview', { token });
      setData(overview);
      setAttStaffId(prev => prev || (overview.staff[0]?.id ?? ''));
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load administration data.');
    }
  }, [token]);

  useEffect(() => {
    void loadOverview();
    const socket = io();
    socket.on('connect', () => {
      socket.emit('subscribe:staff', { token, role: 'administration' }, (ack: { ok: boolean; error?: string }) => {
        if (!ack?.ok) setError(ack?.error ?? 'Socket authorization failed.');
      });
      void loadOverview();
    });
    socket.on('administration:changed', () => {
      void loadOverview();
    });
    return () => {
      socket.disconnect();
    };
  }, [token, loadOverview]);

  async function addInventoryItem(e: FormEvent) {
    e.preventDefault();
    setBusy(true);
    setError('');
    try {
      await apiFetch<void>('/api/administration/inventory', {
        method: 'POST',
        token,
        body: {
          name: invName,
          sku: invSku,
          unit: invUnit,
          storageQuantity: Number(invQty),
          reorderLevel: Number(invReorder)
        }
      });
      setInvName('');
      setInvSku('');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add inventory item.');
    } finally {
      setBusy(false);
    }
  }

  async function submitMovement(itemId: string) {
    const qty = Number(movQty[itemId] ?? '10');
    const type = movType[itemId] ?? 'restock';
    setBusy(true);
    setError('');
    try {
      await apiFetch<void>(`/api/administration/inventory/${itemId}/movement`, {
        method: 'POST',
        token,
        body: { type, quantity: qty, reason: movReason[itemId] ?? '' }
      });
      setMovReason(prev => ({ ...prev, [itemId]: '' }));
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Stock movement failed.');
    } finally {
      setBusy(false);
    }
  }

  async function clockInStaff(e: FormEvent) {
    e.preventDefault();
    if (!attStaffId) return;
    setBusy(true);
    setError('');
    try {
      await apiFetch<void>('/api/administration/attendance', {
        method: 'POST',
        token,
        body: { staffId: attStaffId, status: attStatus, notes: attNotes }
      });
      setAttNotes('');
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not log attendance.');
    } finally {
      setBusy(false);
    }
  }

  async function clockOut(attendanceId: string) {
    setBusy(true);
    setError('');
    try {
      await apiFetch<void>('/api/administration/attendance', {
        method: 'POST',
        token,
        body: { action: 'clock_out', attendanceId }
      });
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not clock out.');
    } finally {
      setBusy(false);
    }
  }

  async function updateReviewStatus(id: string, status: ReviewRow['status']) {
    setBusy(true);
    setError('');
    try {
      await apiFetch<void>(`/api/administration/reviews/${id}`, {
        method: 'PATCH',
        token,
        body: { status }
      });
      await loadOverview();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update review.');
    } finally {
      setBusy(false);
    }
  }

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button type="button" className="retry-btn" onClick={() => void loadOverview()}>
            Retry
          </button>
        </div>
      )}

      <div className="subnav" role="tablist">
        <button type="button" aria-pressed={tab === 'inventory'} onClick={() => setTab('inventory')}>
          Inventory & Stock Movements
        </button>
        <button type="button" aria-pressed={tab === 'consumption'} onClick={() => setTab('consumption')}>
          Consumption Reports
        </button>
        <button type="button" aria-pressed={tab === 'pnl'} onClick={() => setTab('pnl')}>
          Order History & Profit/Loss
        </button>
        <button type="button" aria-pressed={tab === 'attendance'} onClick={() => setTab('attendance')}>
          Attendance
        </button>
        <button type="button" aria-pressed={tab === 'reviews'} onClick={() => setTab('reviews')}>
          Reviews
        </button>
      </div>

      {!data ? (
        <article className="status-card">
          <h2>Loading administration data...</h2>
        </article>
      ) : tab === 'inventory' ? (
        <div className="stack">
          <article className="panel-card">
            <p className="eyebrow">ADD STORAGE ITEM</p>
            <h2>Register raw ingredient or supply</h2>
            <form className="form-inline" onSubmit={e => void addInventoryItem(e)}>
              <input placeholder="Item name" value={invName} required onChange={e => setInvName(e.target.value)} />
              <input placeholder="SKU" value={invSku} required onChange={e => setInvSku(e.target.value)} />
              <input placeholder="Unit (kg, liters)" value={invUnit} required onChange={e => setInvUnit(e.target.value)} />
              <input type="number" min="0" placeholder="Storage qty" value={invQty} required onChange={e => setInvQty(e.target.value)} />
              <input type="number" min="0" placeholder="Reorder level" value={invReorder} required onChange={e => setInvReorder(e.target.value)} />
              <button type="submit" disabled={busy}>
                Add item
              </button>
            </form>
          </article>

          <article className="panel-card">
            <p className="eyebrow">STORAGE & KITCHEN STOCK</p>
            <h2>Inventory levels ({data.inventory.length})</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>SKU</th>
                    <th>Item</th>
                    <th>Storage Stock</th>
                    <th>Kitchen Stock</th>
                    <th>Reorder</th>
                    <th>Record Movement</th>
                  </tr>
                </thead>
                <tbody>
                  {data.inventory.map(item => {
                    const low = item.storage_quantity <= item.reorder_level;
                    return (
                      <tr key={item.id}>
                        <td>
                          <code>{item.sku}</code>
                        </td>
                        <td>{item.name}</td>
                        <td>
                          <strong>
                            {item.storage_quantity} {item.unit}
                          </strong>{' '}
                          {low && <span className="badge red">Low</span>}
                        </td>
                        <td>{item.kitchen_stock != null ? `${item.kitchen_stock} portions` : 'Raw supply'}</td>
                        <td>{item.reorder_level}</td>
                        <td>
                          <div className="movement-controls">
                            <select
                              value={movType[item.id] ?? 'restock'}
                              onChange={e =>
                                setMovType(prev => ({
                                  ...prev,
                                  [item.id]: e.target.value as 'restock' | 'transfer_to_kitchen' | 'waste' | 'adjustment'
                                }))
                              }
                            >
                              <option value="restock">Restock storage</option>
                              {item.variant_id && <option value="transfer_to_kitchen">Transfer to kitchen</option>}
                              <option value="waste">Record waste</option>
                              <option value="adjustment">Set storage count</option>
                            </select>
                            <input
                              type="number"
                              min="1"
                              value={movQty[item.id] ?? '10'}
                              onChange={e => setMovQty(prev => ({ ...prev, [item.id]: e.target.value }))}
                            />
                            <input
                              type="text"
                              placeholder="Reason"
                              value={movReason[item.id] ?? ''}
                              onChange={e => setMovReason(prev => ({ ...prev, [item.id]: e.target.value }))}
                            />
                            <button type="button" disabled={busy} onClick={() => void submitMovement(item.id)}>
                              Apply
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </article>

          <article className="panel-card">
            <p className="eyebrow">AUDIT LOG</p>
            <h2>Recent stock movements</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Time</th>
                    <th>Item</th>
                    <th>Type</th>
                    <th>Storage Δ</th>
                    <th>Kitchen Δ</th>
                    <th>By</th>
                    <th>Reason</th>
                  </tr>
                </thead>
                <tbody>
                  {data.movements.map(m => (
                    <tr key={m.id}>
                      <td>{formatTime(m.created_at)}</td>
                      <td>{m.item_name}</td>
                      <td>
                        <code>{m.movement_type}</code>
                      </td>
                      <td>{m.storage_delta > 0 ? `+${m.storage_delta}` : m.storage_delta}</td>
                      <td>{m.kitchen_delta > 0 ? `+${m.kitchen_delta}` : m.kitchen_delta}</td>
                      <td>{m.performed_by}</td>
                      <td>{m.reason}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </div>
      ) : tab === 'consumption' ? (
        <div className="stack">
          <div className="kpi-row">
            <article className="kpi-card">
              <p className="eyebrow">TOTAL ORDERS</p>
              <strong>{data.summary.totalOrders}</strong>
            </article>
            <article className="kpi-card">
              <p className="eyebrow">BILLED REVENUE</p>
              <strong>{money(data.summary.billedMinor)}</strong>
            </article>
            <article className="kpi-card">
              <p className="eyebrow">COLLECTED PAYMENTS</p>
              <strong>{money(data.summary.collectedMinor)}</strong>
            </article>
          </div>

          <article className="panel-card">
            <p className="eyebrow">CONSUMPTION & SLA BREAKDOWN</p>
            <h2>Portions consumed & kitchen timing</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Category</th>
                    <th>Dish</th>
                    <th>Size</th>
                    <th>Ordered</th>
                    <th>Revenue</th>
                    <th>Kitchen Stock</th>
                    <th>Early / On Time / Late</th>
                  </tr>
                </thead>
                <tbody>
                  {data.consumption.map(row => (
                    <tr key={row.id}>
                      <td>{row.category}</td>
                      <td>{row.name}</td>
                      <td>{row.size}</td>
                      <td>{row.portions_ordered}</td>
                      <td>{money(row.revenue_minor)}</td>
                      <td>{row.kitchen_stock}</td>
                      <td>
                        <span className="badge green">{row.early_count}</span>{' '}
                        <span className="badge yellow">{row.on_time_count}</span>{' '}
                        <span className="badge red">{row.late_count}</span>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </div>
      ) : tab === 'pnl' ? (
        <div className="stack">
          <div className="kpi-row">
            <article className="kpi-card">
              <p className="eyebrow">REVENUE (COLLECTED)</p>
              <strong>{money(data.profitAndLoss.revenueMinor)}</strong>
            </article>
            <article className="kpi-card">
              <p className="eyebrow">COST OF GOODS (COGS)</p>
              <strong>{money(data.profitAndLoss.cogsMinor)}</strong>
            </article>
            <article className="kpi-card">
              <p className="eyebrow">WASTE COST</p>
              <strong>{money(data.profitAndLoss.wasteCostMinor)}</strong>
            </article>
            <article className="kpi-card">
              <p className="eyebrow">AUTOMATIC PROFIT / LOSS</p>
              <strong>
                {money(data.profitAndLoss.grossProfitMinor)} ({data.profitAndLoss.grossMarginPct}%)
              </strong>
            </article>
          </div>

          <article className="panel-card">
            <p className="eyebrow">ORDER HISTORY</p>
            <h2>Completed & paid dining sessions</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Session</th>
                    <th>Table</th>
                    <th>Opened</th>
                    <th>Closed</th>
                    <th>Orders</th>
                    <th>Total Billed</th>
                    <th>Total Paid</th>
                  </tr>
                </thead>
                <tbody>
                  {data.orderHistory.map(row => (
                    <tr key={row.sessionId}>
                      <td>#{row.sessionId}</td>
                      <td>{row.tableLabel}</td>
                      <td>{formatTime(row.openedAt)}</td>
                      <td>{formatTime(row.closedAt)}</td>
                      <td>{row.orderCount}</td>
                      <td>{money(row.totalMinor)}</td>
                      <td>{money(row.paidMinor)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </div>
      ) : tab === 'attendance' ? (
        <div className="stack">
          <article className="panel-card">
            <p className="eyebrow">SHIFT CHECK-IN</p>
            <h2>Log staff attendance</h2>
            <form className="form-inline" onSubmit={e => void clockInStaff(e)}>
              <select value={attStaffId} onChange={e => setAttStaffId(e.target.value)}>
                {data.staff.map(s => (
                  <option key={s.id} value={s.id}>
                    {s.name} ({s.role})
                  </option>
                ))}
              </select>
              <select value={attStatus} onChange={e => setAttStatus(e.target.value as 'present' | 'late')}>
                <option value="present">Present</option>
                <option value="late">Late</option>
              </select>
              <input placeholder="Shift note" value={attNotes} onChange={e => setAttNotes(e.target.value)} />
              <button type="submit" disabled={busy}>
                Clock in
              </button>
            </form>
          </article>

          <article className="panel-card">
            <p className="eyebrow">ATTENDANCE LOG</p>
            <h2>Recent shifts</h2>
            <div className="table-wrap">
              <table>
                <thead>
                  <tr>
                    <th>Staff</th>
                    <th>Role</th>
                    <th>Date</th>
                    <th>Clock in</th>
                    <th>Clock out</th>
                    <th>Status</th>
                    <th>Notes</th>
                    <th></th>
                  </tr>
                </thead>
                <tbody>
                  {data.attendance.map(row => (
                    <tr key={row.id}>
                      <td>{row.staff_name}</td>
                      <td>{row.role}</td>
                      <td>{row.shift_date.slice(0, 10)}</td>
                      <td>{formatTime(row.clock_in)}</td>
                      <td>{formatTime(row.clock_out)}</td>
                      <td>
                        <span className={`badge ${row.status === 'present' ? 'green' : row.status === 'late' ? 'yellow' : 'gray'}`}>
                          {row.status}
                        </span>
                      </td>
                      <td>{row.notes || '—'}</td>
                      <td>
                        {!row.clock_out && (
                          <button type="button" className="ghost-btn" disabled={busy} onClick={() => void clockOut(row.id)}>
                            Clock out
                          </button>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </article>
        </div>
      ) : (
        <div className="stack">
          <div className="filters-scroll">
            {(['all', 'new', 'reviewed', 'archived'] as const).map(st => (
              <button key={st} type="button" aria-pressed={reviewFilter === st} onClick={() => setReviewFilter(st)}>
                {st[0].toUpperCase() + st.slice(1)}
              </button>
            ))}
          </div>

          <div className="staff-grid">
            {data.reviews
              .filter(r => reviewFilter === 'all' || r.status === reviewFilter)
              .map(review => (
                <article key={review.id} className="panel-card">
                  <div className="ticket-head">
                    <p className="eyebrow">
                      {review.table_label ?? 'Table'} · {formatTime(review.created_at)}
                    </p>
                    <span className={`badge ${review.status === 'new' ? 'yellow' : review.status === 'reviewed' ? 'green' : 'gray'}`}>
                      {review.status}
                    </span>
                  </div>
                  <h3>Overall: {'★'.repeat(review.rating)}{'☆'.repeat(5 - review.rating)}</h3>
                  <p className="muted small">
                    Food: {review.food_rating}/5 · Service: {review.service_rating}/5
                  </p>
                  <p>{review.comment || 'No written comment.'}</p>
                  <div className="inline-actions">
                    <button
                      type="button"
                      className="ghost-btn"
                      disabled={busy}
                      onClick={() => void updateReviewStatus(review.id, 'reviewed')}
                    >
                      Mark reviewed
                    </button>
                    <button
                      type="button"
                      className="ghost-btn"
                      disabled={busy}
                      onClick={() => void updateReviewStatus(review.id, 'archived')}
                    >
                      Archive
                    </button>
                  </div>
                </article>
              ))}
          </div>
        </div>
      )}
    </>
  );
}

export function AdministrationPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  return (
    <StaffLayout
      requiredRole="administration"
      title="Operations & Administration"
      subtitle="Control storage inventory, stock movements, consumption reports, staff attendance, and customer reviews."
      onNavigate={onNavigate}
    >
      {({ token }) => <AdministrationConsole token={token} />}
    </StaffLayout>
  );
}
