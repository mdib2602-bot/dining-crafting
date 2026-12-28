import { useEffect, useMemo, useState } from 'react';
import { addonServingGrams, backgroundStyle, money, resolveItemImage, scaleAddonNutrition } from '../../shared/format';
import { localizeAddonName, localizeCategoryBlurb, localizeCategoryLabel, localizeSize, localizeVariantName, t, useLang } from '../../shared/i18n';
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
  styleKey?: string;
  go?: (path: string) => void;
  onAddMeal: (selectedVariants: MenuVariant[], selectedAddons: { addon: MenuAddon; grams: number }[], mealLabel: string) => void;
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
  const [lang] = useLang();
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
        const out = item.stock <= 0;
        return (
          <button
            key={item.id}
            type="button"
            className="cx-opt cx-opt-rich"
            role="radio"
            aria-checked={on}
            disabled={out}
            onClick={() => onSelect(item.id)}
          >
            <span className={`cx-radio ${on ? 'on' : ''}`}>{on && <span />}</span>
            <span className="cx-opt-thumb" style={backgroundStyle(resolveItemImage(images, item))} />
            <span className="cx-opt-label">
              <span>
                {localizeVariantName(item, lang)} {out && <span className="cx-tag out">{t(lang, 'outOfStock')}</span>}
              </span>
              <small>
                {localizeSize(item.size, lang)} · {item.calories} kcal · {item.protein_g}g protein
              </small>
            </span>
            <span className="cx-opt-price">{out ? 'Unavailable' : money(item.price)}</span>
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

function groupAddons(addons: MenuAddon[], allAddons: MenuAddon[], sectionList?: CategoryConfig[]): { title: string; items: MenuAddon[] }[] {
  const specs: { section: string; title: string }[] =
    sectionList && sectionList.length > 0
      ? sectionList.map(s => ({ section: s.key, title: s.label }))
      : DEFAULT_ADDON_GROUPS.map(g => ({ section: g.section, title: g.title }));
  const hasExplicitSections = Boolean(sectionList && sectionList.length > 0);
  const used = new Set<number>();
  const groups = specs
    .map(g => {
      const items = addons.filter(a => !used.has(a.id) && resolveAddonSection(a) === g.section);
      items.forEach(a => used.add(a.id));
      const existsAnywhere = allAddons.some(a => resolveAddonSection(a) === g.section);
      return { title: g.title, items, keepEmpty: hasExplicitSections && !existsAnywhere };
    })
    .filter(g => g.items.length > 0 || g.keepEmpty)
    .map(({ title, items }) => ({ title, items }));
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
  { key: 'plate', label: 'Plate' },
  { key: 'bowl', label: 'Grain Bowl' },
  { key: 'pide-flatbread', label: 'Pide & Flatbread' },
  { key: 'salad-bowl', label: 'Salad Bowl' },
  { key: 'panino', label: 'Panino & Toast' }
];

export function MealBuilder({ menu, addons, craftStyles, addonSections, images, busy, styleKey, go, onAddMeal }: Props) {
  const [lang] = useLang();
  const mains = useMemo(() => menu.filter(m => Boolean(m.craft_base)), [menu]);
  const sides = useMemo(() => menu.filter(m => m.meal_role === 'side'), [menu]);
  const drinks = useMemo(() => menu.filter(m => m.meal_role === 'drink'), [menu]);
  const extras = useMemo(() => menu.filter(m => m.meal_role === 'extra'), [menu]);

  const styleDefs = useMemo(
    () =>
      craftStyles && craftStyles.length > 0
        ? craftStyles.map(s => ({ key: s.key, label: s.label, blurb: s.blurb || '', defaultCategory: s.default_category || '' }))
        : DEFAULT_BASE_TABS.map(s => ({ ...s, blurb: '', defaultCategory: '' })),
    [craftStyles]
  );

  const baseTabs = useMemo(() => {
    const items: { key: BaseFilter; label: string; match: (m: MenuVariant) => boolean }[] = [
      { key: 'all', label: 'All Bases', match: () => true }
    ];
    for (const st of styleDefs) {
      items.push({ key: st.key, label: st.label, match: m => m.craft_base === st.key });
    }
    return items;
  }, [styleDefs]);

  const [baseFilter, setBaseFilter] = useState<BaseFilter>(() => styleKey || 'all');

  useEffect(() => {
    if (styleKey) {
      setBaseFilter(styleKey);
      const nextMains = mains.filter(m => m.craft_base === styleKey);
      if (nextMains.length > 0) {
        setMainId(prev =>
          nextMains.some(m => m.id === prev && m.stock > 0)
            ? prev
            : (nextMains.find(m => m.stock > 0) ?? nextMains[0])?.id ?? null
        );
      } else {
        setMainId(null);
      }
    } else {
      setBaseFilter('all');
    }
  }, [styleKey, mains]);
  const filteredMains = useMemo(() => {
    const tab = baseTabs.find(t => t.key === baseFilter) ?? baseTabs[0];
    return mains.filter(tab.match);
  }, [mains, baseFilter, baseTabs]);

  const [mainId, setMainId] = useState<number | null>(() => (mains.find(m => m.stock > 0) ?? mains[0])?.id ?? null);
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

  useEffect(() => {
    const valid = (id: number | null) => {
      if (id === null) return false;
      const item = menu.find(m => m.id === id);
      return Boolean(item && item.stock > 0);
    };
    if (mainId !== null && !valid(mainId)) {
      setMainId(mains.find(m => m.stock > 0)?.id ?? null);
    }
    if (sideId !== null && !valid(sideId)) setSideId(null);
    if (drinkId !== null && !valid(drinkId)) setDrinkId(null);
    if (extraId !== null && !valid(extraId)) setExtraId(null);
  }, [menu, mains, mainId, sideId, drinkId, extraId]);

  function selectBaseFilter(key: BaseFilter) {
    setBaseFilter(key);
    if (key !== 'all') {
      const tab = baseTabs.find(t => t.key === key);
      if (tab) {
        const nextMains = mains.filter(tab.match);
        const currentOk = nextMains.some(m => m.id === mainId && m.stock > 0);
        if (!currentOk) {
          setMainId(nextMains.find(m => m.stock > 0)?.id ?? null);
        }
      }
    }
  }

  const activeBaseStyle = useMemo(
    () => selected.find(v => Boolean(v.craft_base))?.craft_base ?? (styleKey || null),
    [selected, styleKey]
  );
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

  const chosenAddonSelections = useMemo(
    () =>
      visibleAddons
        .filter(a => (addonGrams[a.id] ?? 0) > 0)
        .map(addon => ({ addon, grams: addonGrams[addon.id] })),
    [visibleAddons, addonGrams]
  );

  const totalAddonCount = chosenAddonSelections.length;
  const totalAddonGrams = useMemo(
    () => chosenAddonSelections.reduce((sum, item) => sum + item.grams, 0),
    [chosenAddonSelections]
  );

  const chosenAddonSummary = useMemo(
    () => chosenAddonSelections.map(({ addon, grams }) => `${addon.name} (${grams}g)`).join(', '),
    [chosenAddonSelections]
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
    return chosenAddonSelections.reduce((acc, { addon, grams }) => {
      const scaled = scaleAddonNutrition(addon, grams);
      return {
        price: acc.price + scaled.price,
        calories: acc.calories + scaled.calories,
        protein: acc.protein + scaled.proteinG,
        fiber: acc.fiber + scaled.fiberG
      };
    }, base);
  }, [selected, chosenAddonSelections]);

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

  const addonGroups = useMemo(() => groupAddons(visibleAddons, addons, addonSections), [visibleAddons, addons, addonSections]);

  function handleAdd() {
    onAddMeal(selected, chosenAddonSelections, 'Custom Meal');
    setFlash(true);
    setTimeout(() => setFlash(false), 1400);
  }

  if (!menu.length) return null;

  // Dedicated Craft Style Hub (/craft): pick a style card to open its own builder page (/craft/:styleKey)
  if (!styleKey && go) {
    return (
      <>
        <div className="cx-page-title">
          <h1>Craft Your Plate</h1>
        </div>
        <p className="cx-muted cx-lead">
          Choose one of our {styleDefs.length} signature craft styles. Each style opens its own dedicated builder with curated bases and ingredients.
        </p>

        <div className="cx-hub-grid">
          {styleDefs.map(st => {
            const list = mains.filter(m => m.craft_base === st.key);
            const minPrice = list.length > 0 ? Math.min(...list.map(v => v.price)) : null;
            const img =
              (list[0] ? resolveItemImage(images, list[0]) : undefined)
              ?? (st.defaultCategory ? images.categories?.[st.defaultCategory] : undefined)
              ?? images.hero
              ?? '/hero-craft.jpg';
            return (
              <button
                key={st.key}
                type="button"
                className="cx-hub-card"
                onClick={() => go(`/craft/${encodeURIComponent(st.key)}`)}
              >
                <span className="cx-hub-img" style={backgroundStyle(img)} />
                <span className="cx-hub-body">
                  <strong>{localizeCategoryLabel(st.label, lang)}</strong>
                  {st.blurb && <small>{localizeCategoryBlurb(st.blurb, lang)}</small>}
                  <span className="cx-hub-meta">
                    <span>{list.length} {lang === 'tr' ? 'taban' : (list.length === 1 ? 'base' : 'bases')}</span>
                    <span>{minPrice !== null ? `${t(lang, 'from')} ${money(minPrice)}` : (lang === 'tr' ? 'Yakında' : 'Coming soon')}</span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </>
    );
  }

  const activeStyleDef = styleKey ? styleDefs.find(s => s.key === styleKey) : null;

  return (
    <>
      {activeStyleDef && go ? (
        <div className="cx-subhead">
          <button type="button" className="cx-back static" aria-label="All craft styles" onClick={() => go('/craft')}>
            <Icon.Back />
          </button>
          <h1>{localizeCategoryLabel(activeStyleDef.label, lang)}</h1>
          <span className="cx-optional">{filteredMains.length} {lang === 'tr' ? 'taban' : 'bases'}</span>
        </div>
      ) : (
        <div className="cx-page-title">
          <h1>Craft Your Plate</h1>
        </div>
      )}
      <p className="cx-muted cx-lead">
        {activeStyleDef?.blurb ? localizeCategoryBlurb(activeStyleDef.blurb, lang) : 'Choose your base, then add exact proteins, cheeses, veggies, and sauces with live nutrition.'}
      </p>

      {go && (
        <div className="cx-tabs" role="tablist" aria-label="Craft styles">
          <button type="button" className="cx-tab" onClick={() => go('/craft')}>
            {lang === 'tr' ? 'TÜM STİLLER' : 'ALL STYLES'}
          </button>
          {styleDefs.map(st => (
            <button
              key={st.key}
              type="button"
              role="tab"
              aria-selected={styleKey === st.key}
              className={`cx-tab ${styleKey === st.key ? 'active' : ''}`}
              onClick={() => go(`/craft/${encodeURIComponent(st.key)}`)}
            >
              {localizeCategoryLabel(st.label, lang).toLocaleUpperCase(lang === 'tr' ? 'tr-TR' : 'en-US')}
            </button>
          ))}
        </div>
      )}

      <div className="cx-card cx-summary-top">
        <div className="cx-card-head">
          <h2>Your creation</h2>
          <strong className="cx-big-price sm">{money(totals.price)}</strong>
        </div>
        {selected.length === 0 ? (
          <p className="cx-muted small">Choose a sandwich, pizza, side, or drink to start crafting.</p>
        ) : (
          <p className="cx-muted small">
            {selected.map(v => `${localizeVariantName(v, lang)} (${localizeSize(v.size, lang)})`).join(' + ')}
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
          <span className="cx-optional">
            {styleKey ? `${filteredMains.length} base${filteredMains.length === 1 ? '' : 's'}` : `${Math.max(0, baseTabs.length - 1)} styles`}
          </span>
        </div>
        {!styleKey && (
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
                {localizeCategoryLabel(tab.label, lang)}
              </button>
            ))}
          </div>
        )}
        {filteredMains.length === 0 ? (
          <p className="cx-muted small" style={{ marginTop: 8 }}>
            {lang === 'tr' ? 'Bu stile henüz taban eklenmedi.' : 'No bases added to this style yet.'}
          </p>
        ) : filteredMains.map(item => {
          const on = item.id === mainId;
          const out = item.stock <= 0;
          return (
            <button
              key={item.id}
              type="button"
              className="cx-opt cx-opt-rich"
              role="radio"
              aria-checked={on}
              disabled={out}
              onClick={() => setMainId(item.id)}
            >
              <span className={`cx-radio ${on ? 'on' : ''}`}>{on && <span />}</span>
              <span className="cx-opt-thumb" style={backgroundStyle(resolveItemImage(images, item))} />
              <span className="cx-opt-label">
                <span>
                  {localizeVariantName(item, lang)} {out && <span className="cx-tag out">{t(lang, 'outOfStock')}</span>}
                </span>
                <small>
                  {localizeSize(item.size, lang)} · {item.calories} kcal · {item.protein_g}g protein
                </small>
              </span>
              <span className="cx-opt-price">{out ? 'Unavailable' : money(item.price)}</span>
            </button>
          );
        })}
      </div>

      {addonGroups.length > 0 && (
        <>
          <div className="cx-card" style={{ paddingTop: 14, paddingBottom: 14 }}>
            <div className="cx-mode-row" style={{ marginBottom: 0 }}>
              <p className="cx-muted small" style={{ margin: 0 }}>
                {activeBaseLabel ? `${activeBaseLabel} · ` : ''}
                {totalAddonCount > 0 ? `${totalAddonCount} selected · ${totalAddonGrams}g added` : 'Measure by portions (Qty) or exact grams'}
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
          </div>

          {addonGroups.map((group, idx) => {
            const stepNum = idx + 2;
            const groupCount = group.items.filter(a => (addonGrams[a.id] ?? 0) > 0).length;
            const groupGrams = group.items.reduce((sum, a) => sum + (addonGrams[a.id] ?? 0), 0);
            return (
              <div key={group.title} className="cx-card">
                <div className="cx-card-head">
                  <h2>
                    <span className="cx-step-dot">{stepNum}</span> {group.title}
                  </h2>
                  <span className="cx-optional">
                    {groupCount > 0 ? `${groupCount} · ${groupGrams}g` : 'Optional'}
                  </span>
                </div>
                {group.items.length === 0 ? (
                  <p className="cx-muted small" style={{ marginTop: 6 }}>
                    {lang === 'tr' ? 'Bu bölüme henüz malzeme eklenmedi.' : 'No ingredients added to this section yet.'}
                  </p>
                ) : group.items.map(addon => {
                  const grams = addonGrams[addon.id] ?? 0;
                  const unitGrams = addonServingGrams(addon);
                  const ratio = grams > 0 ? grams / unitGrams : 1;
                  const displayQty = addonMode === 'qty' ? `${Math.round((grams / unitGrams) * 10) / 10}×` : `${grams}g`;
                  return (
                    <div key={addon.id} className={`cx-opt cx-opt-qty${grams > 0 ? ' active' : ''}`}>
                      <span className="cx-opt-label">
                        <span>
                          {localizeAddonName(addon.name, lang)}{' '}
                          <span className="cx-grams-badge">
                            {grams > 0 ? `${grams}g` : `${unitGrams}g / ${lang === 'tr' ? 'porsiyon' : 'serving'}`}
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
            );
          })}
        </>
      )}

      <OptionStep
        step={2 + addonGroups.length}
        title="Add a side"
        hint="Crispy fries or a fresh charred herb salad."
        items={sides}
        selectedId={sideId}
        images={images}
        onSelect={setSideId}
      />
      <OptionStep
        step={3 + addonGroups.length}
        title="Pick a drink"
        hint="Soft drinks, sparkling waters, and artisan mocktails."
        items={drinks}
        selectedId={drinkId}
        images={images}
        onSelect={setDrinkId}
      />
      <OptionStep
        step={4 + addonGroups.length}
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
          <button
            type="button"
            className="cx-cta"
            disabled={busy || selected.length === 0 || selected.some(v => v.stock <= 0)}
            onClick={handleAdd}
          >
            {flash ? 'Added to cart' : 'Add crafted meal'}
          </button>
        </div>
      </div>
    </>
  );
}
