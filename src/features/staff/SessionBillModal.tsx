import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../shared/api';
import { formatDateTime, money } from '../../shared/format';
import { printGuestReceipt } from '../../shared/print';
import type { SessionBillDetails } from '../../shared/types';

export function useSessionBillModal(token: string) {
  const [bill, setBill] = useState<SessionBillDetails | null>(null);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const openBill = useCallback(async (sessionId: string) => {
    setBill(null);
    setError('');
    setLoading(true);
    try {
      const details = await apiFetch<SessionBillDetails>(`/api/staff/sessions/${sessionId}`, { token });
      setBill(details);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to load bill details.');
    } finally {
      setLoading(false);
    }
  }, [token]);

  const closeBill = useCallback(() => {
    setBill(null);
    setError('');
    setLoading(false);
  }, []);

  return { bill, loading, error, openBill, closeBill };
}

type Props = {
  bill: SessionBillDetails | null;
  loading: boolean;
  error: string;
  onRefundPayment?: (paymentId: string, reason: string) => Promise<void>;
  onVoidItem?: (itemId: string, type: 'void' | 'comp', reason: string) => Promise<void>;
  onClose: () => void;
};

export function SessionBillModal({ bill, loading, error, onRefundPayment, onVoidItem, onClose }: Props) {
  const [refundingId, setRefundingId] = useState<string | null>(null);
  const [refundReason, setRefundReason] = useState('');
  const [refundBusy, setRefundBusy] = useState(false);
  const [voidingId, setVoidingId] = useState<string | null>(null);
  const [voidType, setVoidType] = useState<'void' | 'comp'>('void');
  const [voidReason, setVoidReason] = useState('');
  const [voidBusy, setVoidBusy] = useState(false);

  useEffect(() => {
    setRefundingId(null);
    setRefundReason('');
    setVoidingId(null);
    setVoidReason('');
  }, [bill?.sessionId]);

  useEffect(() => {
    if (!bill && !loading && !error) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === 'Escape') onClose();
    }
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [bill, loading, error, onClose]);

  if (!bill && !loading && !error) return null;

  const balanceLabel = bill
    ? bill.balanceMinor < 0
      ? 'CHANGE / OVERPAID'
      : bill.balanceMinor > 0
        ? 'BALANCE DUE'
        : 'STATUS'
    : 'BALANCE';

  const balanceValue = bill
    ? bill.balanceMinor < 0
      ? money(Math.abs(bill.balanceMinor))
      : bill.balanceMinor > 0
        ? money(bill.balanceMinor)
        : 'Paid in full'
    : '';

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label="Session bill details"
      onClick={e => {
        if (e.target === e.currentTarget) onClose();
      }}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 1000,
        background: 'rgba(10, 7, 5, 0.82)',
        WebkitBackdropFilter: 'blur(6px)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: 'clamp(8px, 3vw, 18px)'
      }}
    >
      <div
        className="panel-card"
        style={{
          width: '100%',
          maxWidth: 780,
          maxHeight: '88vh',
          overflowY: 'auto',
          margin: 0
        }}
      >
        <div
          style={{
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'flex-start',
            gap: 12,
            flexWrap: 'wrap',
            marginBottom: 14
          }}
        >
          <div>
            <p className="eyebrow">ITEMIZED BILL DETAILS</p>
            <h2>
              {bill ? `Session #${bill.sessionId} · ${bill.tableLabel}` : 'Loading bill details...'}
            </h2>
            {bill && (
              <p className="muted small">
                Opened {formatDateTime(bill.openedAt)}
                {bill.closedAt ? ` · Closed ${formatDateTime(bill.closedAt)}` : ' · Still open'}
              </p>
            )}
          </div>
          <div className="inline-actions">
            {bill && (
              <button type="button" className="ghost-btn" onClick={() => printGuestReceipt(bill)}>
                Print Receipt (80mm)
              </button>
            )}
            <button type="button" onClick={onClose}>
              Close
            </button>
          </div>
        </div>

        {loading && <p className="muted">Loading itemized orders and payments...</p>}
        {error && <p className="error-text">{error}</p>}

        {bill && !loading && (
          <div className="stack">
            <div className="kpi-row">
              <article className="kpi-card">
                <p className="eyebrow">TOTAL BILLED</p>
                <strong>{money(bill.totalMinor)}</strong>
              </article>
              <article className="kpi-card">
                <p className="eyebrow">TOTAL PAID</p>
                <strong>{money(bill.paidMinor)}</strong>
                {(bill.totalTipMinor ?? 0) > 0 && (
                  <div className="muted small">+ {money(bill.totalTipMinor ?? 0)} tips</div>
                )}
              </article>
              <article className="kpi-card">
                <p className="eyebrow">{balanceLabel}</p>
                <strong>{balanceValue}</strong>
              </article>
            </div>

            {bill.billing && bill.billing.subtotalMinor > 0 && (
              <div
                style={{
                  border: '1px solid rgba(212, 175, 99, 0.22)',
                  borderRadius: 14,
                  padding: 14,
                  background: 'rgba(201, 164, 92, 0.04)'
                }}
              >
                <p className="eyebrow" style={{ marginBottom: 8 }}>
                  TAX &amp; BILL SUMMARY
                </p>
                <ul className="line-list">
                  <li className="line-row">
                    <span>Items subtotal</span>
                    <strong>{money(bill.billing.subtotalMinor)}</strong>
                  </li>
                  <li className="line-row">
                    <span>
                      {bill.billing.taxMode === 'tax_free' || bill.billing.taxRatePct <= 0
                        ? 'Tax (Tax-Free · 0%)'
                        : bill.billing.taxMode === 'exclusive'
                          ? `+ ${bill.billing.taxLabel} (${bill.billing.taxRatePct}%)`
                          : `Includes ${bill.billing.taxLabel} (${bill.billing.taxRatePct}%)`}
                    </span>
                    <strong>{money(bill.billing.taxMinor)}</strong>
                  </li>
                  {bill.billing.serviceMinor > 0 && (
                    <li className="line-row">
                      <span>
                        + {bill.billing.serviceLabel} ({bill.billing.serviceChargePct}%)
                      </span>
                      <strong>{money(bill.billing.serviceMinor)}</strong>
                    </li>
                  )}
                  {bill.billing.coverFeeMinor > 0 && (
                    <li className="line-row">
                      <span>+ Table / cover fee</span>
                      <strong>{money(bill.billing.coverFeeMinor)}</strong>
                    </li>
                  )}
                  {bill.billing.discountMinor > 0 && (
                    <li className="line-row">
                      <span>Discount</span>
                      <strong>-{money(bill.billing.discountMinor)}</strong>
                    </li>
                  )}
                  <li className="line-row">
                    <strong>Total billed</strong>
                    <strong>{money(bill.totalMinor)}</strong>
                  </li>
                </ul>
              </div>
            )}

            <div>
              <p className="eyebrow" style={{ marginBottom: 8 }}>
                ORDERS ({bill.orders.length})
              </p>
              {bill.orders.length === 0 ? (
                <p className="muted small">No orders recorded for this session.</p>
              ) : (
                <div className="stack">
                  {bill.orders.map(order => (
                    <div
                      key={order.id}
                      style={{
                        border: '1px solid rgba(212, 175, 99, 0.22)',
                        borderRadius: 14,
                        padding: 14,
                        background: 'rgba(201, 164, 92, 0.04)'
                      }}
                    >
                      <div
                        style={{
                          display: 'flex',
                          justifyContent: 'space-between',
                          alignItems: 'center',
                          gap: 10,
                          marginBottom: 8
                        }}
                      >
                        <div>
                          <strong>Order #{order.id}</strong>{' '}
                          <span className="muted small">
                            · Placed {formatDateTime(order.placedAt)}
                            {order.readyAt ? ` · Ready ${formatDateTime(order.readyAt)}` : ''}
                            {order.completionStatus ? ` · ${order.completionStatus.replace('_', ' ')}` : ''}
                          </span>
                          {order.kitchenNote && (
                            <div className="muted small" style={{ color: '#fde68a', marginTop: 4 }}>
                              Note / Allergy: {order.kitchenNote}
                            </div>
                          )}
                        </div>
                        <strong>{money(order.orderTotalMinor)}</strong>
                      </div>
                      <ul className="line-list">
                        {order.items.map(item => {
                          const isVoided = Boolean(item.voidedAt);
                          return (
                            <li key={item.id} className="line-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: 10 }}>
                                <div>
                                  <div>
                                    <strong style={isVoided ? { textDecoration: 'line-through', opacity: 0.6 } : undefined}>
                                      {item.quantity} × {item.name}
                                    </strong>{' '}
                                    <span className="muted small">
                                      ({item.portionSize}) · {money(item.unitPriceMinor)} each
                                      {item.mealGroup ? ` · ${item.mealGroup}` : ''}
                                    </span>
                                    {isVoided && (
                                      <>
                                        {' '}
                                        <span className="badge red">
                                          {item.voidType === 'comp' ? 'COMPED' : 'VOIDED'}
                                        </span>
                                      </>
                                    )}
                                  </div>
                                  {item.addonsSummary && (
                                    <p className="muted small" style={{ marginTop: 4 }}>
                                      + {item.addonsSummary}
                                    </p>
                                  )}
                                  {isVoided && (
                                    <p className="muted small" style={{ color: '#f3a3ad', marginTop: 2 }}>
                                      {item.voidType === 'comp' ? 'Comped' : 'Voided'} {formatDateTime(item.voidedAt ?? null)} by {item.voidedBy ?? 'staff'}
                                      {item.voidReason ? ` — ${item.voidReason}` : ''}
                                    </p>
                                  )}
                                </div>
                                <div className="inline-actions">
                                  <strong style={isVoided ? { textDecoration: 'line-through', opacity: 0.6 } : undefined}>
                                    {money(item.lineTotalMinor)}
                                  </strong>
                                  {!isVoided && onVoidItem && voidingId !== item.id && (
                                    <button
                                      type="button"
                                      className="ghost-btn"
                                      style={{ padding: '3px 9px', fontSize: 11.5 }}
                                      onClick={() => {
                                        setVoidingId(item.id);
                                        setVoidType('void');
                                        setVoidReason('');
                                      }}
                                    >
                                      Void/Comp
                                    </button>
                                  )}
                                </div>
                              </div>
                              {voidingId === item.id && onVoidItem && (
                                <div className="form-inline" style={{ flexWrap: 'wrap', gap: 6 }}>
                                  <select value={voidType} onChange={e => setVoidType(e.target.value as 'void' | 'comp')}>
                                    <option value="void">Void (error / cancelled)</option>
                                    <option value="comp">Comp (on the house)</option>
                                  </select>
                                  <input
                                    placeholder="Reason (e.g. dropped plate, VIP comp)"
                                    value={voidReason}
                                    onChange={e => setVoidReason(e.target.value)}
                                  />
                                  <button
                                    type="button"
                                    className="danger-btn"
                                    disabled={voidBusy || voidReason.trim().length < 2}
                                    onClick={() => {
                                      setVoidBusy(true);
                                      void onVoidItem(item.id, voidType, voidReason.trim())
                                        .then(() => {
                                          setVoidingId(null);
                                          setVoidReason('');
                                        })
                                        .finally(() => setVoidBusy(false));
                                    }}
                                  >
                                    {voidBusy ? 'Saving...' : `Confirm ${voidType === 'comp' ? 'Comp' : 'Void'}`}
                                  </button>
                                  <button type="button" className="ghost-btn" onClick={() => setVoidingId(null)}>
                                    Cancel
                                  </button>
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="payments-log">
              <p className="eyebrow" style={{ marginBottom: 8 }}>
                RECORDED PAYMENTS ({bill.payments.length})
              </p>
              {bill.payments.length === 0 ? (
                <p className="muted small">No payment transactions recorded.</p>
              ) : (
                <ul className="line-list">
                  {bill.payments.map(p => {
                    const isRefunded = p.status === 'refunded';
                    return (
                      <li key={p.id} className="line-row" style={{ flexDirection: 'column', alignItems: 'stretch', gap: 6 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 10, flexWrap: 'wrap' }}>
                          <span>
                            <strong style={{ textTransform: 'capitalize' }}>{p.method}</strong>{' '}
                            <span className="muted small">
                              · {formatDateTime(p.createdAt)} · by {p.recordedBy}
                              {p.note ? ` — ${p.note}` : ''}
                            </span>
                            {isRefunded && (
                              <>
                                {' '}
                                <span className="badge red">REFUNDED</span>
                              </>
                            )}
                          </span>
                          <div className="inline-actions">
                            <strong style={isRefunded ? { textDecoration: 'line-through', opacity: 0.65 } : undefined}>
                              {money(p.amountMinor)}
                              {!isRefunded && (p.tipMinor ?? 0) > 0 && (
                                <span className="muted small" style={{ fontWeight: 400 }}>
                                  {' '}(+{money(p.tipMinor ?? 0)} tip)
                                </span>
                              )}
                            </strong>
                            {!isRefunded && onRefundPayment && refundingId !== p.id && (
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
                        </div>
                        {isRefunded && (
                          <span className="muted small" style={{ color: '#f3a3ad' }}>
                            Refunded {formatDateTime(p.refundedAt)} by {p.refundedBy ?? 'staff'}
                            {p.refundReason ? ` — ${p.refundReason}` : ''}
                          </span>
                        )}
                        {refundingId === p.id && onRefundPayment && (
                          <div className="form-inline">
                            <input
                              placeholder="Reason for refund (e.g. wrong charge)"
                              value={refundReason}
                              onChange={e => setRefundReason(e.target.value)}
                            />
                            <button
                              type="button"
                              className="danger-btn"
                              disabled={refundBusy || refundReason.trim().length < 2}
                              onClick={() => {
                                setRefundBusy(true);
                                void onRefundPayment(p.id, refundReason.trim())
                                  .then(() => {
                                    setRefundingId(null);
                                    setRefundReason('');
                                  })
                                  .finally(() => setRefundBusy(false));
                              }}
                            >
                              {refundBusy ? 'Refunding...' : 'Confirm Refund'}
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
              )}
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
