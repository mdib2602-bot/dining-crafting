import { useState } from 'react';
import { backgroundStyle, money, resolveItemImage } from '../../shared/format';
import { localizeSize, localizeVariantName, t, useLang } from '../../shared/i18n';
import type { CartLine, CourseKind, MenuImages, MenuVariant, SessionBilling } from '../../shared/types';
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
  onPlace: (kitchenNote: string, course: CourseKind, holdCourse: boolean) => void;
  onBrowse: () => void;
};

const QUICK_NOTES = ['No onions', 'Medium-rare', 'Extra spicy', 'Gluten-free', 'Nut allergy'];

export function CartView({ cart, menu, images, billing, busy, locked, onBack, onChangeQty, onPlace, onBrowse }: Props) {
  const [lang] = useLang();
  const [kitchenNote, setKitchenNote] = useState('');
  const [course, setCourse] = useState<CourseKind>('immediate');
  const [holdCourse, setHoldCourse] = useState(false);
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
                  <h3>{variant ? localizeVariantName(variant, lang) : line.name}</h3>
                  <p className="cx-muted small">
                    {localizeSize(line.size, lang)}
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

      {cart.length > 0 && (
        <div className="cx-card" style={{ marginTop: 14 }}>
          <div className="cx-card-head">
            <h2>{t(lang, 'courseLabel')}</h2>
            <span className="cx-optional">Optional</span>
          </div>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 14 }}>
            {(
              [
                { value: 'immediate', label: t(lang, 'courseImmediate'), hold: false },
                { value: 'starter', label: t(lang, 'courseStarter'), hold: false },
                { value: 'main', label: t(lang, 'courseMainHold'), hold: true },
                { value: 'dessert', label: t(lang, 'courseDessertHold'), hold: true }
              ] as const
            ).map(opt => (
              <button
                key={opt.value}
                type="button"
                className={course === opt.value ? 'cx-tag hot' : 'cx-ghost'}
                style={{ width: 'auto', padding: '7px 12px', fontSize: 12.5, border: '1px solid var(--cx-line)', cursor: 'pointer' }}
                onClick={() => {
                  setCourse(opt.value);
                  setHoldCourse(opt.hold);
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>

          <div className="cx-card-head">
            <h2>{t(lang, 'kitchenNote')}</h2>
            <span className="cx-optional">Optional</span>
          </div>
          <p className="cx-muted small" style={{ marginBottom: 8 }}>
            Sent directly to the chef on your kitchen ticket.
          </p>
          <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6, marginBottom: 10 }}>
            {QUICK_NOTES.map(chip => (
              <button
                key={chip}
                type="button"
                className="cx-ghost"
                style={{ width: 'auto', padding: '6px 12px', fontSize: 12.5 }}
                onClick={() =>
                  setKitchenNote(prev => {
                    const trimmed = prev.trim();
                    if (!trimmed) return chip;
                    if (trimmed.toLowerCase().includes(chip.toLowerCase())) return prev;
                    return `${trimmed}, ${chip}`.slice(0, 180);
                  })
                }
              >
                + {chip}
              </button>
            ))}
          </div>
          <input
            type="text"
            maxLength={180}
            placeholder="e.g. No onions, nut allergy, medium-rare..."
            value={kitchenNote}
            onChange={e => setKitchenNote(e.target.value)}
            style={{ width: '100%', padding: '11px 14px', borderRadius: 12, border: '1px solid var(--cx-line)', font: 'inherit' }}
          />
        </div>
      )}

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
          <button type="button" className="cx-cta full" disabled={busy || locked || cart.length === 0} onClick={() => onPlace(kitchenNote, course, holdCourse)}>
            {locked ? 'Ordering closed' : busy ? 'Sending...' : t(lang, 'placeOrder')}
          </button>
        </div>
      </div>
    </>
  );
}
