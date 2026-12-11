import { useEffect, useMemo, useState } from 'react';
import { backgroundStyle, money, resolveItemImage } from '../../shared/format';
import type { CategoryConfig, MenuAddon, MenuImages, MenuVariant } from '../../shared/types';
import { Icon } from './CxIcons';
import { MacroBars } from './DishView';

type Props = {
  menu: MenuVariant[];
  addons: MenuAddon[];
  craftStyles?: CategoryConfig[];
  addonSections?: CategoryConfig[];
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

type BaseFilter = string;

const DEFAULT_ADDON_GROUPS: { section: string; title: string; match?: (name: string) => boolean }[] = [
  { section: 'protein', title: 'Proteins', match: n => /chicken|shawarma|brisket|beef|tender/i.test(n) },
  { section: 'cheese', title: 'Cheeses', match: n => /mozzarella|cheddar|cheese/i.test(n) },
  { section: 'veggie', title: 'Veggies & Toppings', match: n => /avocado|chickpea|onion|pickle|arugula|tomato/i.test(n) },
  { section: 'sauce', title: 'Sauces & Glazes', match: n => /aioli|mayo|sauce|glaze|harissa/i.test(n) },
  { section: 'extra', title: 'More Extras' }
];

function resolveAddonSection(addon: MenuAddon): string {
  if (addon.section && addon.section !== 'extra') return addon.section;
  const hit = DEFAULT_ADDON_GROUPS.find(g => g.match?.(addon.name));
  return hit ? hit.section : addon.section || 'extra';
}

function addonServingGrams(addon: MenuAddon | string): number {
  if (typeof addon !== 'string') {
    const sec = resolveAddonSection(addon);
    if (sec === 'protein') return 100;
    if (sec === 'sauce') return 30;
    if (sec === 'cheese' || sec === 'veggie') return 50;
  }
  const name = typeof addon === 'string' ? addon : addon.name;
  if (/chicken|shawarma|brisket|beef|tender/i.test(name)) return 100;
  if (/aioli|mayo|sauce|glaze|harissa/i.test(name)) return 30;
  return 50;
}

function groupAddons(addons: MenuAddon[], sectionList?: CategoryConfig[]): { title: string; items: MenuAddon[] }[] {
  const specs: { section: string; title: string }[] =
    sectionList && sectionList.length > 0
      ? sectionList.map(s => ({ section: s.key, title: s.label }))
      : DEFAULT_ADDON_GROUPS.map(g => ({ section: g.section, title: g.title }));
  const used = new Set<number>();
  const groups = specs
    .map(g => {
      const items = addons.filter(a => !used.has(a.id) && resolveAddonSection(a) === g.section);
      items.forEach(a => used.add(a.id));
      return { title: g.title, items };
    })
    .filter(g => g.items.length > 0);
  const rest = addons.filter(a => !used.has(a.id));
  if (rest.length > 0) groups.push({ title: 'Other Ingredients', items: rest });
  return groups;
}

const DEFAULT_BASE_TABS: { key: BaseFilter; label: string }[] = [
  { key: 'wrap-sandwich', label: 'Wrap & Sandwich' },
  { key: 'burger', label: 'Burger' },
  { key: 'shawarma', label: 'Shawarma' },
  { key: 'noodles-pasta', label: 'Noodles & Pasta' },
  { key: 'pizza', label: 'Pizza' },
  { key: 'plate', label: 'Plate' }
];

export function MealBuilder({ menu, addons, craftStyles, addonSections, images, busy, onAddMeal }: Props) {
  const mains = useMemo(() => menu.filter(m => Boolean(m.craft_base)), [menu]);
  const sides = useMemo(() => menu.filter(m => m.meal_role === 'side'), [menu]);
  const drinks = useMemo(() => menu.filter(m => m.meal_role === 'drink'), [menu]);
  const extras = useMemo(() => menu.filter(m => m.meal_role === 'extra'), [menu]);

  const baseTabs = useMemo(() => {
    const items: { key: BaseFilter; label: string; match: (m: MenuVariant) => boolean }[] = [
      { key: 'all', label: 'All Bases', match: () => true }
    ];
    const styles =
      craftStyles && craftStyles.length > 0
        ? craftStyles.map(s => ({ key: s.key, label: s.label }))
        : DEFAULT_BASE_TABS;
    for (const st of styles) {
      items.push({ key: st.key, label: st.label, match: m => m.craft_base === st.key });
    }
    return items;
  }, [craftStyles]);

  const [baseFilter, setBaseFilter] = useState<BaseFilter>('all');
  const filteredMains = useMemo(() => {
    const tab = baseTabs.find(t => t.key === baseFilter) ?? baseTabs[0];
    return mains.filter(tab.match);
  }, [mains, baseFilter, baseTabs]);

  const [mainId, setMainId] = useState<number | null>(() => mains[0]?.id ?? null);
  const [sideId, setSideId] = useState<number | null>(null);
  const [drinkId, setDrinkId] = useState<number | null>(null);
  const [extraId, setExtraId] = useState<number | null>(null);
  const [addonMode, setAddonMode] = useState<'qty' | 'grams'>('qty');
  const [addonGrams, setAddonGrams] = useState<Record<number, number>>({});
  const [flash, setFlash] = useState(false);

  const selected = useMemo(() => {
    const ids = [mainId, sideId, drinkId, extraId].filter((x): x is number => x !== null);
    return ids.map(id => menu.find(m => m.id === id)).filter((v): v is MenuVariant => Boolean(v));
  }, [menu, mainId, sideId, drinkId, extraId]);

  function selectBaseFilter(key: BaseFilter) {
    setBaseFilter(key);
    if (key !== 'all') {
      const tab = baseTabs.find(t => t.key === key);
      if (tab) {
        const nextMains = mains.filter(tab.match);
        if (nextMains.length > 0 && !nextMains.some(m => m.id === mainId)) {
          setMainId(nextMains[0].id);
        }
      }
    }
  }

  const activeBaseStyle = useMemo(() => selected.find(v => Boolean(v.craft_base))?.craft_base ?? null, [selected]);
  const activeBaseLabel = useMemo(
    () => (activeBaseStyle ? baseTabs.find(t => t.key === activeBaseStyle)?.label ?? activeBaseStyle : null),
    [activeBaseStyle, baseTabs]
  );
  const visibleAddons = useMemo(
    () =>
      addons.filter(
        a => !a.craft_bases || a.craft_bases.length === 0 || !activeBaseStyle || a.craft_bases.includes(activeBaseStyle)
      ),
    [addons, activeBaseStyle]
  );

  useEffect(() => {
    const allowedIds = new Set(visibleAddons.map(a => a.id));
    setAddonGrams(prev => {
      const entries = Object.entries(prev).filter(([id, g]) => g > 0 && allowedIds.has(Number(id)));
      if (entries.length === Object.keys(prev).length) return prev;
      return Object.fromEntries(entries.map(([id, g]) => [Number(id), g]));
    });
  }, [visibleAddons]);

  const chosenAddons = useMemo(() => {
    const list: MenuAddon[] = [];
    for (const addon of visibleAddons) {
      const g = addonGrams[addon.id] ?? 0;
      if (g <= 0) continue;
      const count = Math.max(1, Math.round(g / addonServingGrams(addon)));
      for (let i = 0; i < count; i++) list.push(addon);
    }
    return list;
  }, [visibleAddons, addonGrams]);

  const totalAddonCount = useMemo(
    () => visibleAddons.filter(a => (addonGrams[a.id] ?? 0) > 0).length,
    [visibleAddons, addonGrams]
  );
  const totalAddonGrams = useMemo(
    () => visibleAddons.reduce((sum, a) => sum + (addonGrams[a.id] ?? 0), 0),
    [visibleAddons, addonGrams]
  );

  const chosenAddonSummary = useMemo(
    () =>
      visibleAddons
        .map(a => {
          const g = addonGrams[a.id] ?? 0;
          if (!g) return '';
          return `${a.name} (${g}g)`;
        })
        .filter(Boolean)
        .join(', '),
    [visibleAddons, addonGrams]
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
    return visibleAddons.reduce((acc, a) => {
      const g = addonGrams[a.id] ?? 0;
      if (g <= 0) return acc;
      const ratio = g / addonServingGrams(a);
      return {
        price: acc.price + Math.round(a.price * ratio),
        calories: acc.calories + Math.round(a.calories * ratio),
        protein: acc.protein + Math.round(a.protein_g * ratio),
        fiber: acc.fiber + Math.round(a.fiber_g * ratio)
      };
    }, base);
  }, [selected, visibleAddons, addonGrams]);

  function changeAddonAmount(addon: MenuAddon, dir: -1 | 1) {
    const unit = addonServingGrams(addon);
    const step = addonMode === 'qty' ? unit : Math.max(15, Math.round(unit / 4));
    const maxGrams = unit * 10;
    setAddonGrams(prev => {
      const next = Math.max(0, Math.min(maxGrams, (prev[addon.id] ?? 0) + dir * step));
      if (next === 0) {
        const copy = { ...prev };
        delete copy[addon.id];
        return copy;
      }
      return { ...prev, [addon.id]: next };
    });
  }

  const addonGroups = useMemo(() => groupAddons(visibleAddons, addonSections), [visibleAddons, addonSections]);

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
          <span className="cx-optional">{Math.max(0, baseTabs.length - 1)} styles</span>
        </div>
        <div className="cx-base-tabs" role="tablist" aria-label="Filter base dish">
          {baseTabs.map(tab => (
            <button
              key={tab.key}
              type="button"
              role="tab"
              aria-selected={baseFilter === tab.key}
              className={`cx-base-tab${baseFilter === tab.key ? ' active' : ''}`}
              onClick={() => selectBaseFilter(tab.key)}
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

      {addonGroups.length > 0 && (
        <div className="cx-card">
          <div className="cx-card-head">
            <h2>
              <span className="cx-step-dot">2</span> Add proteins &amp; ingredients
            </h2>
            <span className="cx-optional">
              {activeBaseLabel ? `${activeBaseLabel} · ` : ''}
              {totalAddonCount ? `${totalAddonCount} · ${totalAddonGrams}g` : 'Qty or Grams'}
            </span>
          </div>
          <div className="cx-mode-row">
            <p className="cx-muted small">
              Switch between portions (Qty) or exact weight (Grams) — protein &amp; calories update live.
            </p>
            <div className="cx-mode-toggle" role="tablist" aria-label="Ingredient measurement mode">
              <button
                type="button"
                role="tab"
                aria-selected={addonMode === 'qty'}
                className={addonMode === 'qty' ? 'active' : ''}
                onClick={() => setAddonMode('qty')}
              >
                By Qty
              </button>
              <button
                type="button"
                role="tab"
                aria-selected={addonMode === 'grams'}
                className={addonMode === 'grams' ? 'active' : ''}
                onClick={() => setAddonMode('grams')}
              >
                By Grams
              </button>
            </div>
          </div>
          {addonGroups.map(group => (
            <div key={group.title} className="cx-addon-group">
              <div className="cx-addon-group-title">{group.title}</div>
              {group.items.map(addon => {
                const grams = addonGrams[addon.id] ?? 0;
                const unitGrams = addonServingGrams(addon);
                const ratio = grams > 0 ? grams / unitGrams : 1;
                const displayQty = addonMode === 'qty' ? `${Math.round((grams / unitGrams) * 10) / 10}×` : `${grams}g`;
                return (
                  <div key={addon.id} className={`cx-opt cx-opt-qty${grams > 0 ? ' active' : ''}`}>
                    <span className="cx-opt-label">
                      <span>
                        {addon.name}{' '}
                        <span className="cx-grams-badge">
                          {grams > 0 ? `${grams}g` : `${unitGrams}g / serving`}
                        </span>
                      </span>
                      <small>
                        +{Math.round(addon.calories * ratio)} kcal · +{Math.round(addon.protein_g * ratio)}g protein · +
                        {Math.round(addon.fiber_g * ratio)}g fiber
                      </small>
                    </span>
                    <span className="cx-opt-right">
                      <span className="cx-opt-price">+{money(Math.round(addon.price * ratio))}</span>
                      <span className="cx-addon-stepper">
                        <button
                          type="button"
                          aria-label={`Remove ${addon.name}`}
                          disabled={selected.length === 0 || grams === 0}
                          onClick={() => changeAddonAmount(addon, -1)}
                        >
                          <Icon.Minus width={14} height={14} />
                        </button>
                        <strong>{grams === 0 ? (addonMode === 'qty' ? '0' : '0g') : displayQty}</strong>
                        <button
                          type="button"
                          aria-label={`Add ${addon.name}`}
                          disabled={selected.length === 0}
                          onClick={() => changeAddonAmount(addon, 1)}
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
