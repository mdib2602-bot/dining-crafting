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

type BaseFilter = 'all' | 'wrap-sandwich' | 'burger' | 'shawarma' | 'noodles-pasta' | 'pizza' | 'plate';

const ADDON_GROUPS: { title: string; match: (name: string) => boolean }[] = [
  { title: 'Proteins', match: n => /chicken|shawarma|brisket|beef|tender/i.test(n) },
  { title: 'Cheeses', match: n => /mozzarella|cheddar|cheese/i.test(n) },
  { title: 'Veggies & Toppings', match: n => /avocado|chickpea|onion|pickle|arugula|tomato/i.test(n) },
  { title: 'Sauces & Glazes', match: n => /aioli|mayo|sauce|glaze|harissa/i.test(n) }
];

function addonServingGrams(name: string): number {
  if (/chicken|shawarma|brisket|beef|tender/i.test(name)) return 100;
  if (/aioli|mayo|sauce|glaze|harissa/i.test(name)) return 30;
  return 50;
}

function groupAddons(addons: MenuAddon[]): { title: string; items: MenuAddon[] }[] {
  const used = new Set<number>();
  const groups = ADDON_GROUPS.map(g => {
    const items = addons.filter(a => !used.has(a.id) && g.match(a.name));
    items.forEach(a => used.add(a.id));
    return { title: g.title, items };
  }).filter(g => g.items.length > 0);
  const rest = addons.filter(a => !used.has(a.id));
  if (rest.length > 0) groups.push({ title: 'More Extras', items: rest });
  return groups;
}

const BASE_TABS: { key: BaseFilter; label: string; match: (m: MenuVariant) => boolean }[] = [
  { key: 'all', label: 'All Bases', match: () => true },
  {
    key: 'wrap-sandwich',
    label: 'Wrap & Sandwich',
    match: m => m.category === 'Sandwiches' && /wrap|sandwich|melt/i.test(m.name) && !/shawarma/i.test(m.name)
  },
  { key: 'burger', label: 'Burger', match: m => /burger/i.test(m.name) },
  { key: 'shawarma', label: 'Shawarma', match: m => /shawarma/i.test(m.name) },
  { key: 'noodles-pasta', label: 'Noodles & Pasta', match: m => /noodle|pasta|penne/i.test(m.name) },
  { key: 'pizza', label: 'Pizza', match: m => m.category === 'Pizza' },
  { key: 'plate', label: 'Plate', match: m => /plate/i.test(m.name) }
];

export function MealBuilder({ menu, addons, images, busy, onAddMeal }: Props) {
  const mains = useMemo(() => menu.filter(m => m.meal_role === 'main'), [menu]);
  const sides = useMemo(() => menu.filter(m => m.meal_role === 'side'), [menu]);
  const drinks = useMemo(() => menu.filter(m => m.meal_role === 'drink'), [menu]);
  const extras = useMemo(() => menu.filter(m => m.meal_role === 'extra'), [menu]);

  const [baseFilter, setBaseFilter] = useState<BaseFilter>('all');
  const filteredMains = useMemo(() => {
    const tab = BASE_TABS.find(t => t.key === baseFilter) ?? BASE_TABS[0];
    return mains.filter(tab.match);
  }, [mains, baseFilter]);

  const [mainId, setMainId] = useState<number | null>(() => mains[0]?.id ?? null);
  const [sideId, setSideId] = useState<number | null>(null);
  const [drinkId, setDrinkId] = useState<number | null>(null);
  const [extraId, setExtraId] = useState<number | null>(null);
  const [addonQtys, setAddonQtys] = useState<Record<number, number>>({});
  const [flash, setFlash] = useState(false);

  const selected = useMemo(() => {
    const ids = [mainId, sideId, drinkId, extraId].filter((x): x is number => x !== null);
    return ids.map(id => menu.find(m => m.id === id)).filter((v): v is MenuVariant => Boolean(v));
  }, [menu, mainId, sideId, drinkId, extraId]);

  const chosenAddons = useMemo(() => {
    const list: MenuAddon[] = [];
    for (const addon of addons) {
      const qty = addonQtys[addon.id] ?? 0;
      for (let i = 0; i < qty; i++) list.push(addon);
    }
    return list;
  }, [addons, addonQtys]);

  const totalAddonCount = chosenAddons.length;
  const totalAddonGrams = useMemo(
    () => chosenAddons.reduce((sum, a) => sum + addonServingGrams(a.name), 0),
    [chosenAddons]
  );

  const chosenAddonSummary = useMemo(
    () =>
      addons
        .map(a => {
          const q = addonQtys[a.id] ?? 0;
          if (!q) return '';
          return `${a.name} (${q * addonServingGrams(a.name)}g)`;
        })
        .filter(Boolean)
        .join(', '),
    [addons, addonQtys]
  );

  const totals = useMemo(() => {
    const base = selected.reduce(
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

  function changeAddonQty(id: number, delta: number) {
    setAddonQtys(prev => {
      const next = Math.max(0, Math.min(10, (prev[id] ?? 0) + delta));
      if (next === 0) {
        const copy = { ...prev };
        delete copy[id];
        return copy;
      }
      return { ...prev, [id]: next };
    });
  }

  const addonGroups = useMemo(() => groupAddons(addons), [addons]);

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
        Pick a Wrap, Sandwich, Burger, Shawarma, Noodles &amp; Pasta, Pizza, or Plate — then freely add proteins and ingredients.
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
            {chosenAddonSummary ? ` + ${chosenAddonSummary}` : ''}
          </p>
        )}
        <MacroBars calories={totals.calories} protein={totals.protein} fiber={totals.fiber} />
      </div>

      <div className="cx-card">
        <div className="cx-card-head">
          <h2>
            <span className="cx-step-dot">1</span> Choose your base
          </h2>
          <span className="cx-optional">6 styles</span>
        </div>
        <div className="cx-base-tabs" role="tablist" aria-label="Filter base dish">
          {BASE_TABS.map(tab => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={baseFilter === tab.key}
              className={`cx-base-tab${baseFilter === tab.key ? ' active' : ''}`}
              onClick={() => setBaseFilter(tab.key)}
            >
              {tab.label}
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
            <span className="cx-optional">
              {totalAddonCount ? `${totalAddonCount} · ${totalAddonGrams}g` : 'Set grams & qty'}
            </span>
          </div>
          <p className="cx-muted small cx-hint">
            Adjust quantity and grams — protein, calories, fiber, and price update live.
          </p>
          {addonGroups.map(group => (
            <div key={group.title} className="cx-addon-group">
              <div className="cx-addon-group-title">{group.title}</div>
              {group.items.map(addon => {
                const qty = addonQtys[addon.id] ?? 0;
                const unitGrams = addonServingGrams(addon.name);
                const mult = qty > 0 ? qty : 1;
                return (
                  <div key={addon.id} className={`cx-opt cx-opt-qty${qty > 0 ? ' active' : ''}`}>
                    <span className="cx-opt-label">
                      <span>
                        {addon.name}{' '}
                        <span className="cx-grams-badge">
                          {qty > 0 ? `${qty * unitGrams}g` : `${unitGrams}g / serving`}
                        </span>
                      </span>
                      <small>
                        +{addon.calories * mult} kcal · +{addon.protein_g * mult}g protein · +{addon.fiber_g * mult}g fiber
                      </small>
                    </span>
                    <span className="cx-opt-right">
                      <span className="cx-opt-price">+{money(addon.price * mult)}</span>
                      <span className="cx-addon-stepper">
                        <button
                          type="button"
                          aria-label={`Remove ${addon.name}`}
                          disabled={selected.length === 0 || qty === 0}
                          onClick={() => changeAddonQty(addon.id, -1)}
                        >
                          <Icon.Minus width={14} height={14} />
                        </button>
                        <strong>{qty}</strong>
                        <button
                          type="button"
                          aria-label={`Add ${addon.name}`}
                          disabled={selected.length === 0}
                          onClick={() => changeAddonQty(addon.id, 1)}
                        >
                          <Icon.Plus width={14} height={14} />
                        </button>
                      </span>
                    </span>
                  </div>
                );
              })}
            </div>
          ))}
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
