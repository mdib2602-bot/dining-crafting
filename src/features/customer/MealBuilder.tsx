import { useMemo, useState } from 'react';
import { backgroundStyle, money, resolveItemImage } from '../../shared/format';
import type { MenuAddon, MenuImages, MenuVariant } from '../../shared/types';
import { Icon } from './CxIcons';
import { MacroBars } from './DishView';

type Props = {
  menu: MenuVariant[];
  addons: MenuAddon[];
  images: MenuImages;
  busy: boolean;
  onAddMeal: (selectedVariants: MenuVariant[], selectedAddons: MenuAddon[], mealLabel: string) => void;
};

function OptionStep({
  step,
  title,
  hint,
  items,
  selectedId,
  images,
  onSelect
}: {
  step: number;
  title: string;
  hint: string;
  items: MenuVariant[];
  selectedId: number | null;
  images: MenuImages;
  onSelect: (id: number | null) => void;
}) {
  return (
    <div className="cx-card">
      <div className="cx-card-head">
        <h2>
          <span className="cx-step-dot">{step}</span> {title}
        </h2>
        <span className="cx-optional">Optional</span>
      </div>
      <p className="cx-muted small cx-hint">{hint}</p>

      <button
        type="button"
        className="cx-opt"
        role="radio"
        aria-checked={selectedId === null}
        onClick={() => onSelect(null)}
      >
        <span className={`cx-radio ${selectedId === null ? 'on' : ''}`}>{selectedId === null && <span />}</span>
        <span className="cx-opt-label">None</span>
      </button>

      {items.map(item => {
        const on = item.id === selectedId;
        return (
          <button
            key={item.id}
            type="button"
            className="cx-opt cx-opt-rich"
            role="radio"
            aria-checked={on}
            onClick={() => onSelect(item.id)}
          >
            <span className={`cx-radio ${on ? 'on' : ''}`}>{on && <span />}</span>
            <span className="cx-opt-thumb" style={backgroundStyle(resolveItemImage(images, item))} />
            <span className="cx-opt-label">
              {item.name}
              <small>
                {item.size} · {item.calories} kcal · {item.protein_g}g protein
              </small>
            </span>
            <span className="cx-opt-price">{money(item.price)}</span>
          </button>
        );
      })}
    </div>
  );
}

export function MealBuilder({ menu, addons, images, busy, onAddMeal }: Props) {
  const mains = useMemo(() => menu.filter(m => m.meal_role === 'main'), [menu]);
  const sides = useMemo(() => menu.filter(m => m.meal_role === 'side'), [menu]);
  const drinks = useMemo(() => menu.filter(m => m.meal_role === 'drink'), [menu]);
  const extras = useMemo(() => menu.filter(m => m.meal_role === 'extra'), [menu]);

  const [baseFilter, setBaseFilter] = useState<'all' | 'Sandwiches' | 'Pizza'>('all');
  const filteredMains = useMemo(
    () => (baseFilter === 'all' ? mains : mains.filter(m => m.category === baseFilter)),
    [mains, baseFilter]
  );

  const [mainId, setMainId] = useState<number | null>(() => mains[0]?.id ?? null);
  const [sideId, setSideId] = useState<number | null>(null);
  const [drinkId, setDrinkId] = useState<number | null>(null);
  const [extraId, setExtraId] = useState<number | null>(null);
  const [addonIds, setAddonIds] = useState<number[]>([]);
  const [flash, setFlash] = useState(false);

  const selected = useMemo(() => {
    const ids = [mainId, sideId, drinkId, extraId].filter((x): x is number => x !== null);
    return ids.map(id => menu.find(m => m.id === id)).filter((v): v is MenuVariant => Boolean(v));
  }, [menu, mainId, sideId, drinkId, extraId]);

  const chosenAddons = useMemo(() => addons.filter(a => addonIds.includes(a.id)), [addons, addonIds]);

  const totals = useMemo(() => {
    const all = [...selected, ...[]];
    const base = all.reduce(
      (acc, v) => ({
        price: acc.price + v.price,
        calories: acc.calories + v.calories,
        protein: acc.protein + v.protein_g,
        fiber: acc.fiber + v.fiber_g
      }),
      { price: 0, calories: 0, protein: 0, fiber: 0 }
    );
    return chosenAddons.reduce(
      (acc, a) => ({
        price: acc.price + a.price,
        calories: acc.calories + a.calories,
        protein: acc.protein + a.protein_g,
        fiber: acc.fiber + a.fiber_g
      }),
      base
    );
  }, [selected, chosenAddons]);

  function toggleAddon(id: number) {
    setAddonIds(prev => (prev.includes(id) ? prev.filter(x => x !== id) : [...prev, id]));
  }

  function handleAdd() {
    onAddMeal(selected, chosenAddons, 'Custom Meal');
    setFlash(true);
    setTimeout(() => setFlash(false), 1400);
  }

  if (!menu.length) return null;

  return (
    <>
      <div className="cx-page-title">
        <h1>Craft Your Plate</h1>
      </div>
      <p className="cx-muted cx-lead">
        Pick a Sandwich or Pizza, then freely add proteins (chicken, shawarma, brisket), cheeses, veggies, and sauces.
      </p>

      <div className="cx-card cx-summary-top">
        <div className="cx-card-head">
          <h2>Your creation</h2>
          <strong className="cx-big-price sm">{money(totals.price)}</strong>
        </div>
        {selected.length === 0 ? (
          <p className="cx-muted small">Choose a sandwich, pizza, side, or drink to start crafting.</p>
        ) : (
          <p className="cx-muted small">
            {selected.map(v => `${v.name} (${v.size})`).join(' + ')}
            {chosenAddons.length ? ` + ${chosenAddons.map(a => a.name).join(', ')}` : ''}
          </p>
        )}
        <MacroBars calories={totals.calories} protein={totals.protein} fiber={totals.fiber} />
      </div>

      <div className="cx-card">
        <div className="cx-card-head">
          <h2>
            <span className="cx-step-dot">1</span> Choose your base
          </h2>
          <span className="cx-optional">Sandwich or Pizza</span>
        </div>
        <div className="cx-base-tabs" role="tablist" aria-label="Filter base dish">
          {(['all', 'Sandwiches', 'Pizza'] as const).map(tab => (
            <button
              key={tab}
              type="button"
              role="tab"
              aria-selected={baseFilter === tab}
              className={`cx-base-tab${baseFilter === tab ? ' active' : ''}`}
              onClick={() => setBaseFilter(tab)}
            >
              {tab === 'all' ? 'All Bases' : tab}
            </button>
          ))}
        </div>
        {filteredMains.map(item => {
          const on = item.id === mainId;
          return (
            <button
              key={item.id}
              type="button"
              className="cx-opt cx-opt-rich"
              role="radio"
              aria-checked={on}
              onClick={() => setMainId(item.id)}
            >
              <span className={`cx-radio ${on ? 'on' : ''}`}>{on && <span />}</span>
              <span className="cx-opt-thumb" style={backgroundStyle(resolveItemImage(images, item))} />
              <span className="cx-opt-label">
                {item.name}
                <small>
                  {item.size} · {item.calories} kcal · {item.protein_g}g protein
                </small>
              </span>
              <span className="cx-opt-price">{money(item.price)}</span>
            </button>
          );
        })}
      </div>

      {addons.length > 0 && (
        <div className="cx-card">
          <div className="cx-card-head">
            <h2>
              <span className="cx-step-dot">2</span> Add proteins &amp; ingredients
            </h2>
            <span className="cx-optional">{chosenAddons.length ? `${chosenAddons.length} added` : 'Freely add any'}</span>
          </div>
          <p className="cx-muted small cx-hint">
            Mix and match chicken, shawarma, brisket, cheeses, fresh veggies, and sauces inside your plate.
          </p>
          {addons.map(addon => {
            const on = addonIds.includes(addon.id);
            return (
              <button
                key={addon.id}
                type="button"
                className="cx-opt"
                role="checkbox"
                aria-checked={on}
                disabled={selected.length === 0}
                onClick={() => toggleAddon(addon.id)}
              >
                <span className={`cx-check ${on ? 'on' : ''}`}>{on && <Icon.Check width={16} height={16} />}</span>
                <span className="cx-opt-label">
                  {addon.name}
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

      <OptionStep
        step={3}
        title="Add a side"
        hint="Crispy fries or a fresh charred herb salad."
        items={sides}
        selectedId={sideId}
        images={images}
        onSelect={setSideId}
      />
      <OptionStep
        step={4}
        title="Pick a drink"
        hint="Fresh lemonade or sparkling iced tea."
        items={drinks}
        selectedId={drinkId}
        images={images}
        onSelect={setDrinkId}
      />
      <OptionStep
        step={5}
        title="Appetizer"
        hint="A warm starter to share."
        items={extras}
        selectedId={extraId}
        images={images}
        onSelect={setExtraId}
      />

      <div className="cx-bar cx-bar-float">
        <div className="cx-bar-inner">
          <div className="cx-bar-total">
            <small>{totals.calories} kcal</small>
            <strong>{money(totals.price)}</strong>
          </div>
          <button type="button" className="cx-cta" disabled={busy || selected.length === 0} onClick={handleAdd}>
            {flash ? 'Added to cart' : 'Add crafted meal'}
          </button>
        </div>
      </div>
    </>
  );
}
