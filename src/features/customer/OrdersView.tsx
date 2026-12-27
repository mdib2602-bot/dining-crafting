import { useState } from 'react';
import { formatDateTime, money, timing } from '../../shared/format';
import { t, useLang } from '../../shared/i18n';
import type { TableOrder, TableState } from '../../shared/types';

type Review = { rating: number; foodRating: number; serviceRating: number; comment: string };

type Props = {
  table: TableState;
  deviceId: string;
  now: number;
  justConfirmed: boolean;
  busy: boolean;
  deletingOrderId: string | null;
  orderingLocked: boolean;
  allOrdersReady: boolean;
  onDelete: (orderId: string) => void;
  onRequestBill: (note: string, scope?: 'shared' | 'individual', cancel?: boolean) => void;
  onCallWaiter: (kind: string, note?: string) => void;
  onApplePay: (tipMinor: number) => void;
  onSubmitReview: (review: Review) => Promise<boolean>;
  go: (path: string) => void;
};

function OrderCard({
  order,
  now,
  mine,
  canDelete,
  lockedReason,
  deleting,
  onDelete
}: {
  order: TableOrder;
  now: number;
  mine: boolean;
  canDelete: boolean;
  lockedReason: string;
  deleting: boolean;
  onDelete: () => void;
}) {
  const [lang] = useLang();
  const status = timing(order, now);
  return (
    <div className={`cx-order ${mine ? 'mine' : ''}`}>
      <div className="cx-order-top">
        <div>
          <strong>Order #{order.id}</strong>
          <span className={`cx-who ${mine ? 'you' : ''}`}>{mine ? t(lang, 'yourPhone') : t(lang, 'anotherPhone')}</span>
          {order.held_until_fired && !order.ready_at && (
            <span className="cx-tag" style={{ marginLeft: 6, background: '#fdf3dc', color: '#7b550d' }}>
              {t(lang, 'heldBadge')}
            </span>
          )}
        </div>
        <span className={`cx-st ${status.tone}`}>{status.label}</span>
      </div>
      <p className="cx-muted small">
        Placed {formatDateTime(order.placed_at)} · Est. {order.estimate_minutes} min · {status.clock}
      </p>
      {order.kitchen_note && (
        <div
          className="small"
          style={{
            marginTop: 6,
            padding: '7px 10px',
            borderRadius: 10,
            background: '#fdf3dc',
            border: '1px solid rgba(180, 128, 30, 0.35)',
            color: '#5c410d',
            fontWeight: 600
          }}
        >
          Chef note: {order.kitchen_note}
        </div>
      )}
      <ul className="cx-order-items">
        {order.items.map(item => (
          <li key={item.id} style={item.voidedAt ? { textDecoration: 'line-through', opacity: 0.65 } : undefined}>
            {item.quantity} × {item.name} ({item.size})
            {item.addonsSummary ? ` + ${item.addonsSummary}` : ''}
            {item.mealGroup ? ` · ${item.mealGroup}` : ''}
            {item.voidedAt && (
              <span className="cx-tag out" style={{ marginLeft: 6 }}>
                {item.voidType === 'comp' ? t(lang, 'comped') : t(lang, 'voided')}
              </span>
            )}
          </li>
        ))}
      </ul>
      {mine && (
        <div className="cx-order-actions">
          {canDelete ? (
            <button type="button" className="cx-danger" disabled={deleting} onClick={onDelete}>
              {deleting ? 'Deleting...' : 'Delete my order'}
            </button>
          ) : (
            <span className="cx-muted small">{lockedReason}</span>
          )}
        </div>
      )}
    </div>
  );
}

export function OrdersView({
  table,
  deviceId,
  now,
  justConfirmed,
  busy,
  deletingOrderId,
  orderingLocked,
  allOrdersReady,
  onDelete,
  onRequestBill,
  onCallWaiter,
  onApplePay,
  onSubmitReview,
  go
}: Props) {
  const [lang] = useLang();
  const [note, setNote] = useState('');
  const [splitWays, setSplitWays] = useState<number>(1);
  const [tipPct, setTipPct] = useState<number>(0);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewSaved, setReviewSaved] = useState(false);
  const [rating, setRating] = useState(5);
  const [foodRating, setFoodRating] = useState(5);
  const [serviceRating, setServiceRating] = useState(5);
  const [comment, setComment] = useState('');

  const mine = table.orders.filter(o => o.device_id === deviceId);
  const others = table.orders.filter(o => o.device_id !== deviceId);
  const myOrdersReady = mine.length > 0 && mine.every(o => Boolean(o.ready_at));
  const mySubtotal = mine.reduce(
    (sum, o) => sum + o.items.reduce((s, item) => s + item.quantity * item.unitPrice, 0),
    0
  );
  const taxMode = table.billing?.taxMode ?? 'tax_free';
  const taxRatePct = table.billing?.taxRatePct ?? 0;
  const taxLabel = table.billing?.taxLabel ?? 'KDV';
  const svcPct = table.billing?.serviceChargePct ?? 0;
  const myTaxMinor =
    mySubtotal > 0 && taxMode !== 'tax_free' && taxRatePct > 0
      ? taxMode === 'exclusive'
        ? Math.round((mySubtotal * taxRatePct) / 100)
        : Math.round(mySubtotal - mySubtotal / (1 + taxRatePct / 100))
      : 0;
  const myAddedTax = taxMode === 'exclusive' ? myTaxMinor : 0;
  const mySvcMinor = mySubtotal > 0 && svcPct > 0 ? Math.round((mySubtotal * svcPct) / 100) : 0;
  const myTotalMinor = mySubtotal + myAddedTax + mySvcMinor;

  const approval = table.billApproval;
  const requiredDevices = approval?.requiredDevices ?? [];
  const sharedApprovals = approval?.sharedApprovals ?? [];
  const deviceLabels = approval?.deviceLabels ?? {};
  const iApprovedShared = sharedApprovals.includes(deviceId);
  const isMultiDevice = requiredDevices.length > 1;
  const sharedApprovedCount = requiredDevices.filter(d => sharedApprovals.includes(d)).length;
  const myIndividualReq = (approval?.individualRequests ?? []).find(r => r.deviceId === deviceId);
  const [indNote, setIndNote] = useState('');

  return (
    <>
      <div className="cx-page-title">
        <h1>Orders</h1>
      </div>

      {justConfirmed && (
        <div className="cx-banner ok" role="status">
          Order confirmed and sent to the kitchen. You can delete your own order while it is still waiting to start.
        </div>
      )}

      {table.orders.length === 0 ? (
        <div className="cx-empty-state">
          <h2>No orders yet</h2>
          <p className="cx-muted">Orders from every phone at {table.label} will appear here.</p>
          <button type="button" className="cx-cta inline" onClick={() => go('/menu')}>
            Browse menu
          </button>
        </div>
      ) : (
        <div className="cx-orders-grid">
          <div>
            <div className="cx-card">
              <div className="cx-card-head">
                <h2>Your orders</h2>
                <span className="cx-optional">{mine.length}</span>
              </div>
              {mine.length === 0 && <p className="cx-muted small">You have not ordered from this phone yet.</p>}
              {mine.map(order => (
                <OrderCard
                  key={order.id}
                  order={order}
                  now={now}
                  mine
                  canDelete={!order.started_at && !orderingLocked}
                  lockedReason={orderingLocked ? 'Payment confirmed, order locked' : 'Kitchen started, cannot delete'}
                  deleting={deletingOrderId === order.id}
                  onDelete={() => onDelete(order.id)}
                />
              ))}
            </div>

            {others.length > 0 && (
              <div className="cx-card">
                <div className="cx-card-head">
                  <h2>Other phones</h2>
                  <span className="cx-optional">{others.length}</span>
                </div>
                <p className="cx-muted small cx-hint">
                  These orders are on the shared bill. You can only delete orders placed from your own phone.
                </p>
                {others.map(order => (
                  <OrderCard
                    key={order.id}
                    order={order}
                    now={now}
                    mine={false}
                    canDelete={false}
                    lockedReason=""
                    deleting={false}
                    onDelete={() => undefined}
                  />
                ))}
              </div>
            )}
          </div>

          <div>
            <div className="cx-card">
              <div className="cx-card-head">
                <h2>Shared bill</h2>
                <span className="cx-optional">{table.label}</span>
              </div>
              {table.openedAt && (
                <p className="cx-muted small" style={{ marginBottom: 10 }}>
                  Session opened {formatDateTime(table.openedAt)}
                </p>
              )}
              {table.orders.flatMap(order =>
                order.items.map(item => (
                  <div key={`${order.id}-${item.id}`} className="cx-bill-row">
                    <span>
                      {item.quantity} × {item.name} ({item.size})
                      {item.addonsSummary ? ` + ${item.addonsSummary}` : ''}
                    </span>
                    <strong>{money(item.quantity * item.unitPrice)}</strong>
                  </div>
                ))
              )}
              {table.billing && table.billing.subtotalMinor > 0 && (
                <>
                  <div className="cx-bill-row">
                    <span>Items subtotal</span>
                    <strong>{money(table.billing.subtotalMinor)}</strong>
                  </div>
                  <div className="cx-bill-row">
                    <span>
                      {table.billing.taxMode === 'tax_free' || table.billing.taxRatePct <= 0
                        ? 'Tax (Tax-Free · 0%)'
                        : table.billing.taxMode === 'exclusive'
                          ? `+ ${table.billing.taxLabel} (${table.billing.taxRatePct}%)`
                          : `Includes ${table.billing.taxLabel} (${table.billing.taxRatePct}%)`}
                    </span>
                    <strong>{money(table.billing.taxMinor)}</strong>
                  </div>
                  {table.billing.serviceMinor > 0 && (
                    <div className="cx-bill-row">
                      <span>
                        + {table.billing.serviceLabel} ({table.billing.serviceChargePct}%)
                      </span>
                      <strong>{money(table.billing.serviceMinor)}</strong>
                    </div>
                  )}
                  {table.billing.coverFeeMinor > 0 && (
                    <div className="cx-bill-row">
                      <span>+ Table / cover fee</span>
                      <strong>{money(table.billing.coverFeeMinor)}</strong>
                    </div>
                  )}
                  {table.billing.discountMinor > 0 && (
                    <div className="cx-bill-row">
                      <span>Discount</span>
                      <strong>-{money(table.billing.discountMinor)}</strong>
                    </div>
                  )}
                </>
              )}
              <div className="cx-bill-totals">
                <div>
                  <span>Total billed</span>
                  <strong>{money(table.totalMinor)}</strong>
                </div>
                <div>
                  <span>Paid</span>
                  <strong>{money(table.paidMinor)}</strong>
                </div>
                <div className="due">
                  <span>Remaining</span>
                  <strong>{money(table.balanceMinor)}</strong>
                </div>
              </div>

              {table.paymentConfirmedAt ? (
                <div className="cx-banner ok">
                  Payment confirmed on {formatDateTime(table.paymentConfirmedAt)}. New orders are closed for this session.
                </div>
              ) : table.billRequestedAt ? (
                <div className="cx-banner ok">
                  Shared bill requested on {formatDateTime(table.billRequestedAt)}. A waiter is on the way.
                </div>
              ) : (
                <div className="cx-bill-request">
                  {!allOrdersReady && (
                    <p className="cx-muted small" style={{ marginBottom: 8 }}>
                      Shared bill unlocks once the kitchen finishes every order at the table.
                    </p>
                  )}

                  {isMultiDevice && (
                    <div className="cx-approval-box">
                      <p className="cx-muted small" style={{ fontWeight: 700, marginBottom: 6 }}>
                        All {requiredDevices.length} phones must confirm to bring the shared bill ({sharedApprovedCount}/{requiredDevices.length} approved)
                      </p>
                      <div className="cx-approval-pills">
                        {requiredDevices.map(dev => {
                          const ok = sharedApprovals.includes(dev);
                          const label = dev === deviceId ? 'Your phone' : (deviceLabels[dev] ?? 'Guest phone');
                          return (
                            <span key={dev} className={`cx-tag ${ok ? 'hot' : ''}`}>
                              {label} {ok ? '✓' : '…'}
                            </span>
                          );
                        })}
                      </div>
                    </div>
                  )}

                  <input
                    placeholder="Optional note (e.g. split card and cash)"
                    value={note}
                    onChange={e => setNote(e.target.value)}
                  />
                  {iApprovedShared ? (
                    <div className="cx-banner ok" style={{ marginTop: 8 }}>
                      <div>
                        Your phone approved the shared bill. Waiting for the other phones ({sharedApprovedCount}/{requiredDevices.length}).
                      </div>
                      <button
                        type="button"
                        className="cx-ghost"
                        style={{ marginTop: 8 }}
                        disabled={busy}
                        onClick={() => onRequestBill('', 'shared', true)}
                      >
                        Cancel my approval
                      </button>
                    </div>
                  ) : (
                    <button
                      type="button"
                      className="cx-cta"
                      disabled={busy || !allOrdersReady}
                      onClick={() => onRequestBill(note, 'shared', false)}
                    >
                      {!allOrdersReady
                        ? 'Waiting for kitchen to finish all orders'
                        : isMultiDevice
                          ? `Approve shared bill (${sharedApprovedCount}/${requiredDevices.length})`
                          : 'Bring the shared bill'}
                    </button>
                  )}
                </div>
              )}

              {mine.length > 0 && !table.paymentConfirmedAt && (
                <div className="cx-individual-bill">
                  <div className="cx-card-head" style={{ marginBottom: 6 }}>
                    <h3>Pay my orders only</h3>
                    <strong>{money(myTotalMinor)}</strong>
                  </div>
                  <p className="cx-muted small" style={{ marginBottom: 8 }}>
                    Subtotal {money(mySubtotal)}
                    {myTaxMinor > 0 ? ` · ${taxMode === 'inclusive' ? 'incl.' : '+'} ${taxLabel} ${money(myTaxMinor)}` : ''}
                    {mySvcMinor > 0 ? ` · + Service ${money(mySvcMinor)}` : ''}
                  </p>
                  {myIndividualReq ? (
                    <div className="cx-banner ok">
                      <div>
                        {myIndividualReq.settledAt ? (
                          <strong>Paid / Settled ✓ ({money(myIndividualReq.amountMinor)})</strong>
                        ) : (
                          <>
                            Your individual bill ({money(myIndividualReq.amountMinor)}) was sent to the cashier on{' '}
                            {formatDateTime(myIndividualReq.createdAt)}.
                          </>
                        )}
                      </div>
                      {!myIndividualReq.settledAt && (
                        <button
                          type="button"
                          className="cx-ghost"
                          style={{ marginTop: 8 }}
                          disabled={busy}
                          onClick={() => onRequestBill('', 'individual', true)}
                        >
                          Cancel my bill request
                        </button>
                      )}
                    </div>
                  ) : (
                    <>
                      <input
                        placeholder="Optional note for your check"
                        value={indNote}
                        onChange={e => setIndNote(e.target.value)}
                      />
                      <button
                        type="button"
                        className="cx-ghost"
                        style={{ width: '100%', marginTop: 8 }}
                        disabled={busy || !myOrdersReady}
                        onClick={() => onRequestBill(indNote, 'individual', false)}
                      >
                        {!myOrdersReady
                          ? 'Waiting for kitchen to finish your orders'
                          : `Request bill for my orders only · ${money(myTotalMinor)}`}
                      </button>
                    </>
                  )}
                </div>
              )}

              {table.balanceMinor > 0 && (
                <div style={{ marginTop: 10, padding: '10px 12px', borderRadius: 12, border: '1px solid var(--cx-line)', background: 'rgba(255,255,255,0.55)' }}>
                  <div className="cx-card-head" style={{ marginBottom: 6 }}>
                    <span className="small" style={{ fontWeight: 700 }}>{t(lang, 'splitCalculator')}</span>
                    <strong className="small">
                      {money(Math.ceil(table.balanceMinor / splitWays))} {splitWays > 1 ? `/ ${t(lang, 'perPerson')}` : ''}
                    </strong>
                  </div>
                  <div style={{ display: 'flex', gap: 6 }}>
                    {[1, 2, 3, 4].map(n => (
                      <button
                        key={n}
                        type="button"
                        className={splitWays === n ? 'cx-tag hot' : 'cx-ghost'}
                        style={{ width: 'auto', padding: '5px 12px', fontSize: 12, border: '1px solid var(--cx-line)', cursor: 'pointer' }}
                        onClick={() => setSplitWays(n)}
                      >
                        {n === 1 ? 'Full' : `÷ ${n}`}
                      </button>
                    ))}
                  </div>
                </div>
              )}

              {table.applePay?.enabled && table.balanceMinor > 0 && (() => {
                const tipMinor = Math.round((table.balanceMinor * tipPct) / 100);
                return (
                <div className="cx-applepay">
                  <div style={{ marginBottom: 8 }}>
                    <div className="small" style={{ fontWeight: 600, marginBottom: 6 }}>{t(lang, 'tipOptional')}: {money(tipMinor)}</div>
                    <div style={{ display: 'flex', gap: 6, flexWrap: 'wrap' }}>
                      {[0, 5, 10, 15].map(pct => (
                        <button
                          key={pct}
                          type="button"
                          className={tipPct === pct ? 'cx-tag hot' : 'cx-ghost'}
                          style={{ width: 'auto', padding: '5px 12px', fontSize: 12, border: '1px solid var(--cx-line)', cursor: 'pointer' }}
                          onClick={() => setTipPct(pct)}
                        >
                          {pct === 0 ? 'No tip' : `${pct}%`}
                        </button>
                      ))}
                    </div>
                  </div>
                  <button type="button" className="cx-apple-btn" disabled={busy || !allOrdersReady} onClick={() => onApplePay(tipMinor)}>
                    {!allOrdersReady
                      ? 'Payment unlocks when the kitchen finishes your meals'
                      : table.applePay.demoSimulation
                        ? `Apple Pay (Demo Simulation) · ${money(table.balanceMinor + tipMinor)}`
                        : `Pay with Apple Pay · ${money(table.balanceMinor + tipMinor)}`}
                  </button>
                  {allOrdersReady && table.applePay.demoSimulation && (
                    <p className="cx-muted small">
                      Online payment settles the bill, closes the dining session without cashier confirmation, and renews the table QR automatically.
                    </p>
                  )}
                </div>
                );
              })()}
            </div>

            <div className="cx-card">
              <div className="cx-card-head">
                <h2>Call Waiter</h2>
                <span className="cx-optional">Table service</span>
              </div>
              <p className="cx-muted small" style={{ marginBottom: 10 }}>
                Need something at your table? Tap a button below and our staff will be right over.
              </p>
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 8 }}>
                {['Water', 'Cutlery & Napkins', 'Waiter Assistance'].map(kind => (
                  <button
                    key={kind}
                    type="button"
                    className="cx-ghost"
                    style={{ width: 'auto', padding: '8px 14px' }}
                    disabled={busy}
                    onClick={() => onCallWaiter(kind)}
                  >
                    {kind}
                  </button>
                ))}
              </div>
              {(table.serviceRequests?.length ?? 0) > 0 && (
                <div className="cx-banner ok" style={{ marginTop: 10 }}>
                  {table.serviceRequests!.map(sr => (
                    <div key={sr.id} className="small">
                      <strong>{sr.kind}</strong> requested · {formatDateTime(sr.createdAt)}
                    </div>
                  ))}
                </div>
              )}
            </div>

            <div className="cx-card">
              <div className="cx-card-head">
                <h2>How was it?</h2>
              </div>
              {reviewSaved ? (
                <p className="cx-muted">Thank you for your feedback!</p>
              ) : (
                <>
                  <button type="button" className="cx-ghost" onClick={() => setReviewOpen(v => !v)}>
                    {reviewOpen ? 'Close feedback' : 'Leave table feedback'}
                  </button>
                  {reviewOpen && (
                    <div className="cx-review">
                      <label>
                        Overall
                        <input type="number" min={1} max={5} value={rating} onChange={e => setRating(Number(e.target.value))} />
                      </label>
                      <label>
                        Food
                        <input type="number" min={1} max={5} value={foodRating} onChange={e => setFoodRating(Number(e.target.value))} />
                      </label>
                      <label>
                        Service
                        <input type="number" min={1} max={5} value={serviceRating} onChange={e => setServiceRating(Number(e.target.value))} />
                      </label>
                      <textarea
                        rows={2}
                        placeholder="Tell us about your meal"
                        value={comment}
                        onChange={e => setComment(e.target.value)}
                      />
                      <button
                        type="button"
                        className="cx-cta"
                        disabled={busy}
                        onClick={async () => {
                          const ok = await onSubmitReview({ rating, foodRating, serviceRating, comment });
                          if (ok) {
                            setReviewSaved(true);
                            setReviewOpen(false);
                            setComment('');
                          }
                        }}
                      >
                        Submit feedback
                      </button>
                    </div>
                  )}
                </>
              )}
            </div>
          </div>
        </div>
      )}
    </>
  );
}
