import { backgroundStyle, money, resolveItemImage } from '../../shared/format';
import type { CartLine, MenuImages, MenuVariant, SessionBilling } from '../../shared/types';
import { Icon } from './CxIcons';

type Props = {
  cart: CartLine[];
  menu: MenuVariant[];
  images: MenuImages;
  billing?: SessionBilling;
  busy: boolean;
  locked: boolean;
  onBack: () => void;
  onChangeQty: (lineKey: string, delta: number) => void;
  onPlace: () => void;
  onBrowse: () => void;
};

export function CartView({ cart, menu, images, billing, busy, locked, onBack, onChangeQty, onPlace, onBrowse }: Props) {
  const subtotal = cart.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const kcal = cart.reduce((s, l) => s + l.calories * l.quantity, 0);
  const count = cart.reduce((s, l) => s + l.quantity, 0);

  const taxMode = billing?.taxMode ?? 'tax_free';
  const taxRatePct = billing?.taxRatePct ?? 0;
  const taxLabel = billing?.taxLabel ?? 'KDV';
  const svcPct = billing?.serviceChargePct ?? 0;
  const svcLabel = billing?.serviceLabel ?? 'Service charge';
  const estTax =
    subtotal > 0 && taxMode !== 'tax_free' && taxRatePct > 0
      ? taxMode === 'exclusive'
        ? Math.round((subtotal * taxRatePct) / 100)
        : Math.round(subtotal - subtotal / (1 + taxRatePct / 100))
      : 0;
  const addedTax = taxMode === 'exclusive' ? estTax : 0;
  const estService = subtotal > 0 && svcPct > 0 ? Math.round((subtotal * svcPct) / 100) : 0;
  const estTotal = subtotal + addedTax + estService;

  return (
    <>
      <div className="cx-subhead">
        <button type="button" className="cx-back static" aria-label="Back" onClick={onBack}>
          <Icon.Back />
        </button>
        <h1>Cart</h1>
        <span />
      </div>

      <div className="cx-sheet flat">
        <p className="cx-muted small cx-note">This cart belongs to your phone. Orders from every phone share one table bill.</p>

        {cart.length === 0 ? (
          <div className="cx-empty-state">
            <h2>Your cart is empty</h2>
            <p className="cx-muted">Pick a dish or craft your own meal to get started.</p>
            <button type="button" className="cx-cta inline" onClick={onBrowse}>
              Browse menu
            </button>
          </div>
        ) : (
          cart.map(line => {
            const variant = menu.find(m => m.id === line.variantId);
            return (
              <div key={line.key} className="cx-line">
                <div
                  className="cx-line-thumb"
                  style={backgroundStyle(variant ? resolveItemImage(images, variant) : undefined)}
                />
                <div className="cx-line-info">
                  <h3>{line.name}</h3>
                  <p className="cx-muted small">
                    {line.size}
                    {line.mealGroup ? ` · ${line.mealGroup}` : ''}
                  </p>
                  {line.addonsLabel && <p className="cx-addons-label">+ {line.addonsLabel}</p>}
                  <p className="cx-line-price">
                    {money(line.unitPrice)} <small>· {line.calories * line.quantity} kcal</small>
                  </p>
                </div>
                <div className="cx-stepper">
                  <button type="button" aria-label="Remove one" onClick={() => onChangeQty(line.key, -1)}>
                    {line.quantity === 1 ? <Icon.Trash width={18} height={18} /> : <Icon.Minus width={18} height={18} />}
                  </button>
                  <strong>{line.quantity}</strong>
                  <button type="button" aria-label="Add one" onClick={() => onChangeQty(line.key, 1)}>
                    <Icon.Plus width={18} height={18} />
                  </button>
                </div>
              </div>
            );
          })
        )}
      </div>

      <div className="cx-bar">
        <div className="cx-bar-inner column">
          <div className="cx-subtotal">
            <span>Items subtotal ({count} items · {kcal} kcal)</span>
            <strong>{money(subtotal)}</strong>
          </div>
          {subtotal > 0 && billing && (
            <div className="cx-muted small" style={{ display: 'flex', flexDirection: 'column', gap: 3, marginBottom: 4 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                <span>
                  {taxMode === 'tax_free' || taxRatePct <= 0
                    ? `${taxLabel} (Tax-Free · 0%)`
                    : taxMode === 'exclusive'
                      ? `+ ${taxLabel} (${taxRatePct}%)`
                      : `Includes ${taxLabel} (${taxRatePct}%)`}
                </span>
                <span>{money(estTax)}</span>
              </div>
              {estService > 0 && (
                <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                  <span>
                    + {svcLabel} ({svcPct}%)
                  </span>
                  <span>{money(estService)}</span>
                </div>
              )}
              <div style={{ display: 'flex', justifyContent: 'space-between', color: 'var(--cx-ink)', fontWeight: 700 }}>
                <span>Estimated total</span>
                <span>{money(estTotal)}</span>
              </div>
            </div>
          )}
          <button type="button" className="cx-cta full" disabled={busy || locked || cart.length === 0} onClick={onPlace}>
            {locked ? 'Ordering closed' : busy ? 'Sending...' : 'Place order'}
          </button>
        </div>
      </div>
    </>
  );
}
