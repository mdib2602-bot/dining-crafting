import { useState } from 'react';
import { formatDateTime, money, timing } from '../../shared/format';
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
  onRequestBill: (note: string) => void;
  onApplePay: () => void;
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
  const status = timing(order, now);
  return (
    <div className={`cx-order ${mine ? 'mine' : ''}`}>
      <div className="cx-order-top">
        <div>
          <strong>Order #{order.id}</strong>
          <span className={`cx-who ${mine ? 'you' : ''}`}>{mine ? 'Your phone' : 'Another phone'}</span>
        </div>
        <span className={`cx-st ${status.tone}`}>{status.label}</span>
      </div>
      <p className="cx-muted small">
        Placed {formatDateTime(order.placed_at)} · Est. {order.estimate_minutes} min · {status.clock}
      </p>
      <ul className="cx-order-items">
        {order.items.map(item => (
          <li key={item.id}>
            {item.quantity} × {item.name} ({item.size})
            {item.addonsSummary ? ` + ${item.addonsSummary}` : ''}
            {item.mealGroup ? ` · ${item.mealGroup}` : ''}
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
  onApplePay,
  onSubmitReview,
  go
}: Props) {
  const [note, setNote] = useState('');
  const [reviewOpen, setReviewOpen] = useState(false);
  const [reviewSaved, setReviewSaved] = useState(false);
  const [rating, setRating] = useState(5);
  const [foodRating, setFoodRating] = useState(5);
  const [serviceRating, setServiceRating] = useState(5);
  const [comment, setComment] = useState('');

  const mine = table.orders.filter(o => o.device_id === deviceId);
  const others = table.orders.filter(o => o.device_id !== deviceId);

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
                  Bill requested on {formatDateTime(table.billRequestedAt)}. A waiter is on the way.
                </div>
              ) : (
                <div className="cx-bill-request">
                  <input
                    placeholder="Optional note (e.g. split card and cash)"
                    value={note}
                    onChange={e => setNote(e.target.value)}
                  />
                  <button type="button" className="cx-cta" disabled={busy} onClick={() => onRequestBill(note)}>
                    Bring the bill
                  </button>
                </div>
              )}

              {table.applePay?.enabled && table.balanceMinor > 0 && (
                <div className="cx-applepay">
                  <button type="button" className="cx-apple-btn" disabled={busy || !allOrdersReady} onClick={onApplePay}>
                    {!allOrdersReady
                      ? 'Payment unlocks when the kitchen finishes your meals'
                      : table.applePay.demoSimulation
                        ? `Apple Pay (Demo Simulation) · ${money(table.balanceMinor)}`
                        : `Pay with Apple Pay · ${money(table.balanceMinor)}`}
                  </button>
                  {allOrdersReady && table.applePay.demoSimulation && (
                    <p className="cx-muted small">
                      Online payment settles the bill, closes the dining session without cashier confirmation, and renews the table QR automatically.
                    </p>
                  )}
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
