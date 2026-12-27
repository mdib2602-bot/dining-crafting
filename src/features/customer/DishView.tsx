import { useMemo, useState } from 'react';
import { backgroundStyle, money, resolveItemImage } from '../../shared/format';
import { DIETARY_LABELS, localizeAddonName, localizeCategoryLabel, localizeSize, localizeVariantDesc, localizeVariantName, useLang } from '../../shared/i18n';
import type { MenuAddon, MenuImages, MenuVariant } from '../../shared/types';
import { Icon } from './CxIcons';
import type { Dish } from './dishes';

type Props = {
  dish: Dish;
  addons: MenuAddon[];
  images: MenuImages;
  locked: boolean;
  busy: boolean;
  onBack: () => void;
  onAdd: (variant: MenuVariant, addons: MenuAddon[], quantity: number) => void;
};

export function MacroBars({ calories, protein, fiber }: { calories: number; protein: number; fiber: number }) {
  const calPct = Math.min(100, Math.round((calories / 1400) * 100));
  const protPct = Math.min(100, Math.round((protein / 70) * 100));
  const fiberPct = Math.min(100, Math.round((fiber / 25) * 100));
  return (
    <div className="cx-macros" aria-live="polite">
      <div className="cx-macro">
        <div className="cx-macro-label">
          <span>Calories</span>
          <strong>{calories} kcal</strong>
        </div>
        <div className="cx-meter">
          <div className="cx-meter-fill kcal" style={{ width: `${calPct}%` }} />
        </div>
      </div>
      <div className="cx-macro">
        <div className="cx-macro-label">
          <span>Protein</span>
          <strong>{protein} g</strong>
        </div>
        <div className="cx-meter">
          <div className="cx-meter-fill protein" style={{ width: `${protPct}%` }} />
        </div>
      </div>
      <div className="cx-macro">
        <div className="cx-macro-label">
          <span>Fiber</span>
          <strong>{fiber} g</strong>
        </div>
        <div className="cx-meter">
          <div className="cx-meter-fill fiber" style={{ width: `${fiberPct}%` }} />
        </div>
      </div>
    </div>
  );
}

export function DishView({ dish, addons, images, locked, busy, onBack, onAdd }: Props) {
  const [lang] = useLang();
  const [variantId, setVariantId] = useState<number>(dish.variants[0].id);
  const [addonIds, setAddonIds] = useState<number[]>([]);
  const [qty, setQty] = useState(1);

  const variant = dish.variants.find(v => v.id === variantId) ?? dish.variants[0];
  const chosenAddons = useMemo(() => addons.filter(a => addonIds.includes(a.id)), [addons, addonIds]);
  const showIngredients = dish.category !== 'Drinks' && addons.length > 0;

  const totals = useMemo(
    () => ({
      price: variant.price + chosenAddons.reduce((s, a) => s + a.price, 0),
      calories: variant.calories + chosenAddons.reduce((s, a) => s + a.calories, 0),
      protein: variant.protein_g + chosenAddons.reduce((s, a) => s + a.protein_g, 0),
      fiber: variant.fiber_g + chosenAddons.reduce((s, a) => s + a.fiber_g, 0)
    }),
    [variant, chosenAddons]
  );

  function toggleAddon(id: number) {
    setAddonIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  }

  const unavailable = variant.stock <= 0 || locked;

  return (
    <>
      <div className="cx-dish-hero" style={backgroundStyle(resolveItemImage(images, variant))}>
        <button type="button" className="cx-back" aria-label="Back" onClick={onBack}>
          <Icon.Back />
        </button>
      </div>

      <div className="cx-sheet">
        <div className="cx-card">
          <p className="cx-eyebrow">{localizeCategoryLabel(dish.category, lang)}</p>
          <h1 className="cx-dish-title">{localizeVariantName(variant, lang)}</h1>
          {(variant.dietary_tags?.length ?? 0) > 0 && (
            <div className="cx-tags" style={{ marginBottom: 8 }}>
              {(variant.dietary_tags ?? []).map(tag => (
                <span key={tag} className="cx-tag" style={{ background: 'rgba(180,148,96,0.14)', color: '#6b4e1e' }}>
                  {DIETARY_LABELS[tag]?.[lang] ?? tag}
                </span>
              ))}
            </div>
          )}
          {localizeVariantDesc(variant, lang) && <p className="cx-muted">{localizeVariantDesc(variant, lang)}</p>}
          <p className="cx-big-price">{money(totals.price)}</p>
        </div>

        <div className="cx-card">
          <div className="cx-card-head">
            <h2>Choose size</h2>
            <span className="cx-required">Required</span>
          </div>
          {dish.variants.map(v => (
            <button
              key={v.id}
              type="button"
              className="cx-opt"
              role="radio"
              aria-checked={v.id === variant.id}
              onClick={() => setVariantId(v.id)}
            >
              <span className={`cx-radio ${v.id === variant.id ? 'on' : ''}`}>
                {v.id === variant.id && <span />}
              </span>
              <span className="cx-opt-label">
                {localizeSize(v.size, lang)}
                <small>{v.calories} kcal</small>
              </span>
              <span className="cx-opt-price">{money(v.price)}</span>
            </button>
          ))}
        </div>

        {showIngredients && (
          <div className="cx-card">
            <div className="cx-card-head">
              <h2>Craft your ingredients</h2>
              <span className="cx-optional">Optional</span>
            </div>
            {addons.map(addon => {
              const on = addonIds.includes(addon.id);
              return (
                <button
                  key={addon.id}
                  type="button"
                  className="cx-opt"
                  role="checkbox"
                  aria-checked={on}
                  onClick={() => toggleAddon(addon.id)}
                >
                  <span className={`cx-check ${on ? 'on' : ''}`}>{on && <Icon.Check width={16} height={16} />}</span>
                  <span className="cx-opt-label">
                    {localizeAddonName(addon.name, lang)}
                    <small>
                      +{addon.calories} kcal · +{addon.protein_g}g protein · +{addon.fiber_g}g fiber
                    </small>
                  </span>
                  <span className="cx-opt-price">+{money(addon.price)}</span>
                </button>
              );
            })}
          </div>
        )}

        <div className="cx-card">
          <div className="cx-card-head">
            <h2>Your plate nutrition</h2>
            <span className="cx-optional">{localizeSize(variant.size, lang)}</span>
          </div>
          <MacroBars calories={totals.calories} protein={totals.protein} fiber={totals.fiber} />
          <p className="cx-muted small">Estimated preparation time: about {variant.minutes} minutes.</p>
        </div>
      </div>

      <div className="cx-bar">
        <div className="cx-bar-inner">
          <div className="cx-stepper" aria-label="Quantity">
            <button type="button" aria-label="Decrease" disabled={qty <= 1} onClick={() => setQty(q => Math.max(1, q - 1))}>
              <Icon.Minus width={18} height={18} />
            </button>
            <strong>{qty}</strong>
            <button type="button" aria-label="Increase" disabled={qty >= 15} onClick={() => setQty(q => Math.min(15, q + 1))}>
              <Icon.Plus width={18} height={18} />
            </button>
          </div>
          <button
            type="button"
            className="cx-cta"
            disabled={busy || unavailable}
            onClick={() => onAdd(variant, chosenAddons, qty)}
          >
            {variant.stock <= 0
              ? 'Out of stock'
              : locked
                ? 'Ordering closed'
                : `Add to cart · ${money(totals.price * qty)}`}
          </button>
        </div>
      </div>
    </>
  );
}
