import { useCallback, useEffect, useMemo, useState } from 'react';
import { io } from 'socket.io-client';
import { apiFetch } from '../../shared/api';
import { formatDateTime, matchesDateFilter, money } from '../../shared/format';
import type { DateFilterPreset } from '../../shared/format';
import type { CashierHistoryRow, CashierTable, CashierZReport, PaymentMethod, WaitlistEntry } from '../../shared/types';
import { DateRangeFilterBar } from '../staff/DateRangeFilterBar';
import { SessionBillModal, useSessionBillModal } from '../staff/SessionBillModal';
import { StaffLayout } from '../staff/StaffLayout';

function CashierConsole({ token }: { token: string }) {
  const [tables, setTables] = useState<CashierTable[]>([]);
  const [history, setHistory] = useState<CashierHistoryRow[]>([]);
  const [waitlist, setWaitlist] = useState<WaitlistEntry[]>([]);
  const [zReport, setZReport] = useState<CashierZReport | null>(null);
  const [refundingId, setRefundingId] = useState<string | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [partyName, setPartyName] = useState('');
  const [partySize, setPartySize] = useState('2');
  const [seatTable, setSeatTable] = useState<Record<string, string>>({});
  const [payAmount, setPayAmount] = useState<Record<string, string>>({});
  const [payMethod, setPayMethod] = useState<Record<string, PaymentMethod>>({});
  const [payNote, setPayNote] = useState<Record<string, string>>({});
  const [lastReplacementQr, setLastReplacementQr] = useState<Record<string, string>>({});
  const [error, setError] = useState('');
  const [busySlug, setBusySlug] = useState<string | null>(null);
  const [historyDatePreset, setHistoryDatePreset] = useState<DateFilterPreset>('all');
  const [historyFromDate, setHistoryFromDate] = useState('');
  const [historyToDate, setHistoryToDate] = useState('');
  const billModal = useSessionBillModal(token);

  const filteredHistory = useMemo(
    () =>
      history.filter(h =>
        matchesDateFilter(h.closedAt || h.openedAt, historyDatePreset, historyFromDate, historyToDate)
      ),
    [history, historyDatePreset, historyFromDate, historyToDate]
  );

  const filteredHistoryTotals = useMemo(
    () =>
      filteredHistory.reduce(
        (acc, h) => ({
          billedMinor: acc.billedMinor + h.totalMinor,
          paidMinor: acc.paidMinor + h.paidMinor
        }),
        { billedMinor: 0, paidMinor: 0 }
      ),
    [filteredHistory]
  );

  const loadTables = useCallback(async () => {
    setError('');
    try {
      const [rows, histRows, waitRows, zData] = await Promise.all([
        apiFetch<CashierTable[]>('/api/cashier/tables', { token }),
        apiFetch<CashierHistoryRow[]>('/api/cashier/history', { token }),
        apiFetch<WaitlistEntry[]>('/api/cashier/waitlist', { token }),
        apiFetch<CashierZReport>('/api/cashier/z-report', { token }).catch(() => null)
      ]);
      setTables(rows);
      setHistory(histRows);
      setWaitlist(waitRows);
      if (zData) setZReport(zData);
      setPayAmount(prev => {
        const next: Record<string, string> = {};
        for (const t of rows) {
          if (t.session) {
            next[t.qrSlug] = prev[t.qrSlug] ?? (t.balanceMinor / 100).toFixed(2);
          }
        }
        return next;
      });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load cashier tables.');
    }
  }, [token]);

  useEffect(() => {
    void loadTables();
    const socket = io();
    socket.on('connect', () => {
      socket.emit('subscribe:staff', { token, role: 'cashier' }, (ack: { ok: boolean; error?: string }) => {
        if (!ack?.ok) setError(ack?.error ?? 'Socket authorization failed.');
      });
      void loadTables();
    });
    socket.on('cashier:changed', () => {
      void loadTables();
    });
    return () => {
      socket.disconnect();
    };
  }, [token, loadTables]);

  async function closeSession(table: CashierTable) {
    if (!table.session) return;
    setBusySlug(table.qrSlug);
    setError('');
    try {
      const res = await apiFetch<{ replacementQrToken: string }>(
        `/api/cashier/tables/${encodeURIComponent(table.qrSlug)}/session`,
        {
          method: 'POST',
          token,
          body: { action: 'close', sessionId: table.session }
        }
      );
      if (res?.replacementQrToken) {
        setLastReplacementQr(prev => ({ ...prev, [table.qrSlug]: res.replacementQrToken }));
      }
      await loadTables();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Session closure failed.');
    } finally {
      setBusySlug(null);
    }
  }

  async function addWaitlistParty() {
    if (!partyName.trim()) return;
    setError('');
    try {
      await apiFetch<void>('/api/cashier/waitlist', {
        method: 'POST',
        token,
        body: { partyName: partyName.trim(), partySize: Number(partySize) }
      });
      setPartyName('');
      await loadTables();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not add waitlist party.');
    }
  }

  async function seatParty(entryId: string) {
    const tableSlug = seatTable[entryId] || tables[0]?.qrSlug;
    if (!tableSlug) return;
    setError('');
    try {
      await apiFetch<void>(`/api/cashier/waitlist/${entryId}/seat`, {
        method: 'POST',
        token,
        body: { tableSlug }
      });
      await loadTables();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not assign table.');
    }
  }

  async function recordPayment(table: CashierTable) {
    if (!table.session) return;
    const raw = payAmount[table.qrSlug] ?? (table.balanceMinor / 100).toFixed(2);
    const amountMinor = Math.round(Number(raw) * 100);
    if (!Number.isInteger(amountMinor) || amountMinor <= 0) {
      setError('Enter a positive payment amount.');
      return;
    }
    setBusySlug(table.qrSlug);
    setError('');
    try {
      await apiFetch<void>(`/api/cashier/tables/${encodeURIComponent(table.qrSlug)}/payments`, {
        method: 'POST',
        token,
        body: {
          sessionId: table.session,
          amountMinor,
          method: payMethod[table.qrSlug] ?? 'card',
          note: payNote[table.qrSlug] ?? ''
        }
      });
      setPayNote(prev => ({ ...prev, [table.qrSlug]: '' }));
      const updated = await apiFetch<CashierTable[]>('/api/cashier/tables', { token });
      setTables(updated);
      const fresh = updated.find(t => t.qrSlug === table.qrSlug);
      if (fresh) {
        setPayAmount(prev => ({ ...prev, [table.qrSlug]: (fresh.balanceMinor / 100).toFixed(2) }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Payment recording failed.');
    } finally {
      setBusySlug(null);
    }
  }

  async function updateTableTax(table: CashierTable, body: Record<string, unknown>) {
    if (!table.session) return;
    setBusySlug(table.qrSlug);
    setError('');
    try {
      await apiFetch<void>(`/api/staff/sessions/${table.session}/billing`, {
        method: 'PATCH',
        token,
        body
      });
      const updated = await apiFetch<CashierTable[]>('/api/cashier/tables', { token });
      setTables(updated);
      const fresh = updated.find(t => t.qrSlug === table.qrSlug);
      if (fresh) {
        setPayAmount(prev => ({ ...prev, [table.qrSlug]: (fresh.balanceMinor / 100).toFixed(2) }));
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not update session tax.');
    } finally {
      setBusySlug(null);
    }
  }

  async function resolveServiceRequest(id: string) {
    setError('');
    try {
      await apiFetch<void>(`/api/cashier/service-requests/${id}/resolve`, { method: 'POST', token });
      await loadTables();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not resolve service request.');
    }
  }

  async function settleIndividualBill(table: CashierTable, deviceId: string, amountMinor: number, label: string) {
    if (!table.session) return;
    setBusySlug(table.qrSlug);
    setError('');
    try {
      await apiFetch<void>(`/api/cashier/tables/${table.qrSlug}/payments`, {
        method: 'POST',
        token,
        body: {
          sessionId: table.session,
          amountMinor,
          method: payMethod[table.qrSlug] ?? 'card',
          note: `${label} individual bill`,
          individualDeviceId: deviceId
        }
      });
      await loadTables();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not collect individual bill.');
    } finally {
      setBusySlug(null);
    }
  }

  async function refundPayment(paymentId: string, reason: string) {
    setError('');
    try {
      await apiFetch<unknown>(`/api/staff/payments/${paymentId}/refund`, {
        method: 'POST',
        token,
        body: { reason: reason.trim() }
      });
      setRefundingId(null);
      setRefundReason('');
      await loadTables();
      if (billModal.bill) {
        await billModal.openBill(billModal.bill.sessionId);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Refund failed.');
      throw err;
    }
  }

  const billRequests = tables.filter(
    t => t.session && (t.billRequestedAt || (t.billApproval?.individualRequests.some(r => !r.settledAt) ?? false))
  );
  const serviceAlerts = tables.flatMap(t =>
    (t.serviceRequests ?? []).map(sr => ({ ...sr, tableLabel: t.label }))
  );
  const individualAlertCount = tables.reduce(
    (sum, t) => sum + (t.session ? (t.billApproval?.individualRequests.filter(r => !r.settledAt).length ?? 0) : 0),
    0
  );
  const sharedAlertCount = tables.filter(t => t.session && t.billRequestedAt).length;

  return (
    <>
      {error && (
        <div className="error-banner" role="alert">
          <span>{error}</span>
          <button type="button" className="retry-btn" onClick={() => void loadTables()}>
            Retry
          </button>
        </div>
      )}

      {zReport && (
        <section className="panel-card" style={{ marginBottom: 18 }} aria-label="Today's shift Z-report">
          <p className="eyebrow">TODAY&apos;S SHIFT Z-REPORT (DRAWER SUMMARY)</p>
          <div className="kpi-row" style={{ marginTop: 10 }}>
            {zReport.methods.map(m => (
              <article key={m.method} className="kpi-card">
                <p className="eyebrow" style={{ textTransform: 'uppercase' }}>{m.method.replace('_', ' ')}</p>
                <strong>{money(m.netMinor)}</strong>
                <div className="muted small">
                  {m.count} paid{m.refundCount > 0 ? ` · -${money(m.refundedMinor)} refunded` : ''}
                </div>
              </article>
            ))}
            <article className="kpi-card">
              <p className="eyebrow">NET COLLECTED TODAY</p>
              <strong>{money(zReport.netTotalMinor)}</strong>
              <div className="muted small">
                {zReport.refundCount > 0 ? `Refunds: ${money(zReport.totalRefundedMinor)} (${zReport.refundCount})` : 'No refunds today'}
              </div>
            </article>
          </div>
        </section>
      )}

      {serviceAlerts.length > 0 && (
        <section className="panel-card alert-panel" aria-label="Waiter service requests">
          <p className="eyebrow">CALL WAITER REQUESTS</p>
          <h2>Guest service alerts ({serviceAlerts.length})</h2>
          <div className="bill-req-list">
            {serviceAlerts.map(sr => (
              <div key={sr.id} className="bill-req-chip">
                <strong>
                  {sr.tableLabel} · {sr.kind}
                </strong>
                <span>{formatDateTime(sr.createdAt)}</span>
                {sr.note && <em>“{sr.note}”</em>}
                <button type="button" className="ghost-btn" onClick={() => void resolveServiceRequest(sr.id)}>
                  Mark done
                </button>
              </div>
            ))}
          </div>
        </section>
      )}

      {billRequests.length > 0 && (
        <section className="panel-card alert-panel" aria-label="Bill requests">
          <p className="eyebrow">INCOMING BILL REQUESTS</p>
          <h2>Tables requesting checkout ({sharedAlertCount + individualAlertCount})</h2>
          <div className="bill-req-list">
            {tables
              .filter(t => t.session && t.billRequestedAt)
              .map(t => (
                <div key={`shared-${t.id}`} className="bill-req-chip">
                  <strong>{t.label} · Shared Bill</strong>
                  <span>Requested {formatDateTime(t.billRequestedAt)}</span>
                  <span>Balance: {money(t.balanceMinor)}</span>
                  {t.billRequestNote && <em>“{t.billRequestNote}”</em>}
                </div>
              ))}
            {tables.flatMap(t =>
              t.session
                ? (t.billApproval?.individualRequests ?? [])
                    .filter(ind => !ind.settledAt)
                    .map(ind => (
                      <div key={`ind-${t.id}-${ind.deviceId}`} className="bill-req-chip">
                        <strong>
                          {t.label} · {ind.label} (My Orders Only)
                        </strong>
                        <span>Requested {formatDateTime(ind.createdAt)}</span>
                        <span>Amount: {money(ind.amountMinor)}</span>
                        {ind.note && <em>“{ind.note}”</em>}
                        <button
                          type="button"
                          disabled={busySlug === t.qrSlug || t.openOrders > 0}
                          onClick={() => void settleIndividualBill(t, ind.deviceId, ind.amountMinor, ind.label)}
                        >
                          Collect {money(ind.amountMinor)}
                        </button>
                      </div>
                    ))
                : []
            )}
          </div>
        </section>
      )}

      <div className="staff-grid">
        {tables.map(table => (
          <article key={table.id} className="cashier-card">
            <div className="ticket-head">
              <div>
                <p className="eyebrow">{table.session ? 'ACTIVE SESSION' : 'IDLE · MENU READY'}</p>
                <h2>{table.label}</h2>
              </div>
              {table.billRequestedAt && <span className="badge yellow">Bill requested</span>}
            </div>

            {table.assignedParty && <p className="muted small">Seated party: <strong>{table.assignedParty}</strong></p>}

            <p className="muted small">
              Current QR:{' '}
              <a href={`/table/${encodeURIComponent(table.currentQrToken)}`} target="_blank" rel="noreferrer">
                /table/{table.currentQrToken}
              </a>{' '}
              ·{' '}
              <a href={`/ipad/${encodeURIComponent(table.qrSlug)}`} target="_blank" rel="noreferrer">
                Table iPad
              </a>{' '}
              · QR updated {formatDateTime(table.qrRotatedAt)}
            </p>
            {lastReplacementQr[table.qrSlug] && !table.session && (
              <p className="badge green">New QR active on iPad: {lastReplacementQr[table.qrSlug]}</p>
            )}

            {table.session &&
              !table.billRequestedAt &&
              (table.billApproval?.requiredDevices.length ?? 0) > 1 &&
              (table.billApproval?.sharedApprovals.length ?? 0) > 0 && (
                <p className="badge yellow">
                  Shared bill: {table.billApproval!.sharedApprovals.length}/{table.billApproval!.requiredDevices.length} phones approved
                </p>
              )}
            {table.session && (table.billApproval?.individualRequests.length ?? 0) > 0 && (
              <div className="inline-actions" style={{ flexWrap: 'wrap' }}>
                {table.billApproval!.individualRequests.map(ind => (
                  <span key={ind.deviceId} className={`badge ${ind.settledAt ? 'green' : 'yellow'}`}>
                    {ind.label} bill: {money(ind.amountMinor)}{ind.settledAt ? ' · Paid ✓' : ''}
                  </span>
                ))}
              </div>
            )}

            {table.session ? (
              <>
                <div className="bill-summary">
                  <div>
                    <span>Session opened</span>
                    <strong>{formatDateTime(table.openedAt)}</strong>
                  </div>
                  <div>
                    <span>Orders</span>
                    <strong>
                      {table.totalOrders} ({table.openOrders} in kitchen)
                    </strong>
                  </div>
                  <div>
                    <span>Total billed</span>
                    <strong>{money(table.totalMinor)}</strong>
                  </div>
                  <div>
                    <span>Paid</span>
                    <strong>{money(table.paidMinor)}</strong>
                  </div>
                  <div className="bill-due">
                    <span>Remaining balance</span>
                    <strong>{money(table.balanceMinor)}</strong>
                  </div>
                </div>

                {table.items.length > 0 && (
                  <details open>
                    <summary>Itemized bill ({table.items.length} lines)</summary>
                    <ul className="line-list">
                      {table.items.map((item, idx) => (
                        <li key={idx} className="line-row">
                          <span>
                            {item.quantity} × {item.name} ({item.size}){' '}
                            <small className="muted">{item.ready ? '✓ Ready' : '… Kitchen'}</small>
                          </span>
                          <strong>{money(item.quantity * item.unitPriceMinor)}</strong>
                        </li>
                      ))}
                      {table.billing && table.billing.subtotalMinor > 0 && (
                        <>
                          <li className="line-row">
                            <span className="muted small">Subtotal</span>
                            <strong>{money(table.billing.subtotalMinor)}</strong>
                          </li>
                          <li className="line-row">
                            <span className="muted small">
                              {table.billing.taxMode === 'tax_free' || table.billing.taxRatePct <= 0
                                ? 'Tax (Tax-Free · 0%)'
                                : table.billing.taxMode === 'exclusive'
                                  ? `+ ${table.billing.taxLabel} (${table.billing.taxRatePct}%)`
                                  : `Includes ${table.billing.taxLabel} (${table.billing.taxRatePct}%)`}
                            </span>
                            <strong>{money(table.billing.taxMinor)}</strong>
                          </li>
                          {table.billing.serviceMinor > 0 && (
                            <li className="line-row">
                              <span className="muted small">
                                + {table.billing.serviceLabel} ({table.billing.serviceChargePct}%)
                              </span>
                              <strong>{money(table.billing.serviceMinor)}</strong>
                            </li>
                          )}
                          {table.billing.coverFeeMinor > 0 && (
                            <li className="line-row">
                              <span className="muted small">+ Table / cover fee</span>
                              <strong>{money(table.billing.coverFeeMinor)}</strong>
                            </li>
                          )}
                          {table.billing.discountMinor > 0 && (
                            <li className="line-row">
                              <span className="muted small">Discount</span>
                              <strong>-{money(table.billing.discountMinor)}</strong>
                            </li>
                          )}
                        </>
                      )}
                    </ul>
                    {table.billing && !table.paymentConfirmedAt && (
                      <div className="inline-actions" style={{ marginTop: 8 }}>
                        {table.billing.taxMode !== 'tax_free' && table.billing.taxRatePct > 0 ? (
                          <button
                            type="button"
                            className="ghost-btn"
                            disabled={busySlug === table.qrSlug}
                            onClick={() => void updateTableTax(table, { taxMode: 'tax_free' })}
                          >
                            Make Tax-Free
                          </button>
                        ) : (
                          table.billing.billingOverride && (
                            <button
                              type="button"
                              className="ghost-btn"
                              disabled={busySlug === table.qrSlug}
                              onClick={() => void updateTableTax(table, { resetToDefault: true })}
                            >
                              Restore Restaurant Tax
                            </button>
                          )
                        )}
                      </div>
                    )}
                  </details>
                )}

                {table.payments.length > 0 && (
                  <div className="payments-log">
                    <p className="eyebrow">RECORDED PAYMENTS</p>
                    <ul className="compact-list">
                      {table.payments.map(p => {
                        const isRefunded = p.status === 'refunded';
                        return (
                          <li key={p.id} style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 8, flexWrap: 'wrap' }}>
                              <span>
                                <span style={isRefunded ? { textDecoration: 'line-through', opacity: 0.65 } : undefined}>
                                  {money(p.amountMinor)} via <strong>{p.method}</strong>
                                </span>{' '}
                                ({formatDateTime(p.createdAt)} · {p.recordedBy})
                                {p.note ? ` — ${p.note}` : ''}
                                {isRefunded && (
                                  <>
                                    {' '}
                                    <span className="badge red">Refunded</span>
                                  </>
                                )}
                              </span>
                              {!isRefunded && refundingId !== p.id && (
                                <button
                                  type="button"
                                  className="ghost-btn"
                                  style={{ padding: '4px 10px', fontSize: 12 }}
                                  onClick={() => {
                                    setRefundingId(p.id);
                                    setRefundReason('');
                                  }}
                                >
                                  Refund
                                </button>
                              )}
                            </div>
                            {isRefunded && (
                              <span className="muted small" style={{ color: '#f3a3ad' }}>
                                Refunded {formatDateTime(p.refundedAt)} by {p.refundedBy}
                                {p.refundReason ? ` — ${p.refundReason}` : ''}
                              </span>
                            )}
                            {refundingId === p.id && (
                              <div className="form-inline" style={{ marginTop: 4 }}>
                                <input
                                  placeholder="Refund reason (required)"
                                  value={refundReason}
                                  onChange={e => setRefundReason(e.target.value)}
                                />
                                <button
                                  type="button"
                                  className="danger-btn"
                                  disabled={refundReason.trim().length < 2}
                                  onClick={() => void refundPayment(p.id, refundReason).catch(() => undefined)}
                                >
                                  Confirm Refund
                                </button>
                                <button type="button" className="ghost-btn" onClick={() => setRefundingId(null)}>
                                  Cancel
                                </button>
                              </div>
                            )}
                          </li>
                        );
                      })}
                    </ul>
                  </div>
                )}

                {table.balanceMinor > 0 && (
                  <div className="payment-box">
                    <p className="eyebrow">COLLECT PAYMENT</p>
                    {table.openOrders > 0 ? (
                      <p className="muted small">
                        Waiting for the kitchen to finish all orders ({table.openOrders} remaining) before payment can be collected.
                      </p>
                    ) : (
                      <div className="payment-inputs">
                        <input
                          type="number"
                          step="0.01"
                          min="0.01"
                          aria-label={`Payment amount for ${table.label}`}
                          value={payAmount[table.qrSlug] ?? ''}
                          onChange={e => setPayAmount(prev => ({ ...prev, [table.qrSlug]: e.target.value }))}
                        />
                        <select
                          aria-label={`Payment method for ${table.label}`}
                          value={payMethod[table.qrSlug] ?? 'card'}
                          onChange={e =>
                            setPayMethod(prev => ({ ...prev, [table.qrSlug]: e.target.value as PaymentMethod }))
                          }
                        >
                          <option value="card">Card</option>
                          <option value="cash">Cash</option>
                          <option value="mobile">Mobile</option>
                        </select>
                        <input
                          type="text"
                          placeholder="Payment note (optional)"
                          value={payNote[table.qrSlug] ?? ''}
                          onChange={e => setPayNote(prev => ({ ...prev, [table.qrSlug]: e.target.value }))}
                        />
                        <button
                          type="button"
                          disabled={busySlug === table.qrSlug}
                          onClick={() => void recordPayment(table)}
                        >
                          Record payment
                        </button>
                      </div>
                    )}
                  </div>
                )}

                <div className="card-footer-actions">
                  <button
                    type="button"
                    className="danger-btn"
                    disabled={busySlug === table.qrSlug}
                    onClick={() => void closeSession(table)}
                  >
                    Close Session
                  </button>
                </div>
              </>
            ) : (
              <p className="muted small">
                Guests can scan the iPad QR and browse immediately. A dining session opens automatically on the first accepted order.
              </p>
            )}
          </article>
        ))}
      </div>

      <article className="panel-card" style={{ marginTop: 22 }}>
        <p className="eyebrow">SEATING & WAITLIST</p>
        <h2>Assign party to table</h2>
        <div className="form-inline" style={{ marginTop: 10 }}>
          <input
            placeholder="Party name"
            value={partyName}
            onChange={e => setPartyName(e.target.value)}
          />
          <input
            type="number"
            min="1"
            max="30"
            value={partySize}
            onChange={e => setPartySize(e.target.value)}
            style={{ width: 90 }}
          />
          <button type="button" onClick={() => void addWaitlistParty()}>
            Add to waitlist
          </button>
        </div>
        {waitlist.length > 0 && (
          <ul className="line-list" style={{ marginTop: 12 }}>
            {waitlist.map(w => (
              <li key={w.id} className="line-row">
                <span>
                  <strong>{w.partyName}</strong> ({w.partySize} guests) · Added {formatDateTime(w.createdAt)}
                </span>
                <div className="inline-actions">
                  <select
                    value={seatTable[w.id] ?? tables[0]?.qrSlug ?? ''}
                    onChange={e => setSeatTable(prev => ({ ...prev, [w.id]: e.target.value }))}
                  >
                    {tables.map(t => (
                      <option key={t.id} value={t.qrSlug}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <button type="button" className="ghost-btn" onClick={() => void seatParty(w.id)}>
                    Seat party
                  </button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </article>

      {history.length > 0 && (
        <article className="panel-card" style={{ marginTop: 22 }}>
          <p className="eyebrow">ORDER HISTORY</p>
          <h2>Paid closed sessions</h2>
          <DateRangeFilterBar
            preset={historyDatePreset}
            fromDate={historyFromDate}
            toDate={historyToDate}
            onPresetChange={setHistoryDatePreset}
            onFromChange={setHistoryFromDate}
            onToChange={setHistoryToDate}
            totalCount={history.length}
            filteredCount={filteredHistory.length}
            itemLabel="sessions"
            summary={`Billed: ${money(filteredHistoryTotals.billedMinor)} · Paid: ${money(filteredHistoryTotals.paidMinor)}`}
          />
          <div className="table-wrap">
            <table>
              <thead>
                <tr>
                  <th>Session</th>
                  <th>Table</th>
                  <th>Opened</th>
                  <th>Closed</th>
                  <th>Total Billed</th>
                  <th>Total Paid</th>
                  <th>Details</th>
                </tr>
              </thead>
              <tbody>
                {filteredHistory.length === 0 ? (
                  <tr>
                    <td colSpan={7} className="muted small">
                      No paid closed sessions match the selected date range.
                    </td>
                  </tr>
                ) : (
                  filteredHistory.map(h => (
                    <tr key={h.sessionId}>
                      <td>#{h.sessionId}</td>
                      <td>{h.tableLabel}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(h.openedAt)}</td>
                      <td style={{ whiteSpace: 'nowrap' }}>{formatDateTime(h.closedAt)}</td>
                      <td>{money(h.totalMinor)}</td>
                      <td>{money(h.paidMinor)}</td>
                      <td>
                        <button type="button" className="ghost-btn" onClick={() => void billModal.openBill(h.sessionId)}>
                          View bill
                        </button>
                      </td>
                    </tr>
                  ))
                )}
              </tbody>
            </table>
          </div>
        </article>
      )}

      <SessionBillModal
        bill={billModal.bill}
        loading={billModal.loading}
        error={billModal.error}
        onRefundPayment={refundPayment}
        onClose={billModal.closeBill}
      />
    </>
  );
}

export function CashierPage({ onNavigate }: { onNavigate: (path: string) => void }) {
  return (
    <StaffLayout
      requiredRole="cashier"
      title="Table service & payments"
      subtitle="Open tables, monitor bill requests, inspect itemized bills, collect payments, and close completed sessions."
      onNavigate={onNavigate}
    >
      {({ token }) => <CashierConsole token={token} />}
    </StaffLayout>
  );
}
