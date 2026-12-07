import { backgroundStyle, money, resolveItemImage } from '../../shared/format';
import type { CartLine, MenuImages, MenuVariant } from '../../shared/types';
import { Icon } from './CxIcons';

type Props = {
  cart: CartLine[];
  menu: MenuVariant[];
  images: MenuImages;
  busy: boolean;
  locked: boolean;
  onBack: () => void;
  onChangeQty: (lineKey: string, delta: number) => void;
  onPlace: () => void;
  onBrowse: () => void;
};

export function CartView({ cart, menu, images, busy, locked, onBack, onChangeQty, onPlace, onBrowse }: Props) {
  const subtotal = cart.reduce((s, l) => s + l.unitPrice * l.quantity, 0);
  const kcal = cart.reduce((s, l) => s + l.calories * l.quantity, 0);
  const count = cart.reduce((s, l) => s + l.quantity, 0);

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
            <span>Subtotal ({count} items · {kcal} kcal)</span>
            <strong>{money(subtotal)}</strong>
          </div>
          <button type="button" className="cx-cta full" disabled={busy || locked || cart.length === 0} onClick={onPlace}>
            {locked ? 'Ordering closed' : busy ? 'Sending...' : 'Place order'}
          </button>
        </div>
      </div>
    </>
  );
}
