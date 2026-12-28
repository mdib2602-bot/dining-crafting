import { useEffect, useRef, useState } from 'react';
import { backgroundStyle, money, resolveItemImage } from '../../shared/format';
import { DIETARY_LABELS, localizeCategoryBlurb, localizeCategoryLabel, localizeVariantName, t, useLang } from '../../shared/i18n';
import type { CartLine, DietaryTag, MenuImages, MenuVariant } from '../../shared/types';
import { Icon } from './CxIcons';
import { CATEGORY_META, POPULAR_KEYS, categoryFromSlug, dishInStock, type CategoryMeta, type Dish } from './dishes';

const FILTER_TAGS: DietaryTag[] = ['vegetarian', 'vegan', 'gluten_free', 'spicy', 'halal'];

type Props = {
  dishes: Dish[];
  images: MenuImages;
  categoryMeta?: CategoryMeta[];
  topDishKeys?: string[];
  categorySlug?: string;
  cart: CartLine[];
  locked: boolean;
  go: (path: string) => void;
  onQuickAdd: (variant: MenuVariant) => void;
  onChangeLine: (lineKey: string, delta: number) => void;
};

function DishRow({
  dish,
  images,
  popularSet,
  cart,
  locked,
  go,
  onQuickAdd,
  onChangeLine
}: {
  dish: Dish;
  images: MenuImages;
  popularSet: Set<string>;
  cart: CartLine[];
  locked: boolean;
  go: (path: string) => void;
  onQuickAdd: (variant: MenuVariant) => void;
  onChangeLine: (lineKey: string, delta: number) => void;
}) {
  const [lang] = useLang();
  const first = dish.variants[0];
  const inStock = dishInStock(dish);
  const lineKey = `plate:${first.id}:`;
  const line = cart.find(l => l.key === lineKey);
  const multiSize = dish.variants.length > 1;
  const displayName = localizeVariantName(first, lang);
  const tags = first.dietary_tags ?? [];

  return (
    <div
      className={`cx-dish ${inStock ? '' : 'is-out'}`}
      role="button"
      tabIndex={0}
      onClick={() => go(`/dish/${dish.itemKey}`)}
      onKeyDown={e => {
        if (e.key === 'Enter') go(`/dish/${dish.itemKey}`);
      }}
    >
      <div className="cx-dish-info">
        <div className="cx-tags">
          {!inStock && <span className="cx-tag out">{t(lang, 'outOfStock')}</span>}
          {popularSet.has(dish.itemKey) && <span className="cx-tag hot">{t(lang, 'popular')}</span>}
          {tags.slice(0, 3).map(tag => (
            <span key={tag} className="cx-tag diet">
              {DIETARY_LABELS[tag]?.[lang] ?? tag}
            </span>
          ))}
        </div>
        <h3>{displayName}</h3>
        <p className="cx-kcal">
          {first.calories} kcal · {first.protein_g}g protein
        </p>
        <p className="cx-price">
          {multiSize ? `${t(lang, 'from')} ` : ''}
          {money(first.price)}
        </p>
        <span className="cx-craft-hint">{dish.category === 'Drinks' ? t(lang, 'chooseSize') : t(lang, 'chooseSizeAndIngredients')}</span>
      </div>

      <div className="cx-dish-thumb" style={backgroundStyle(resolveItemImage(images, first))}>
        {inStock && !locked && !line && (
          <button
            type="button"
            className="cx-plus"
            aria-label={`Quick add ${dish.name}`}
            onClick={e => {
              e.stopPropagation();
              onQuickAdd(first);
            }}
          >
            <Icon.Plus width={20} height={20} />
          </button>
        )}
        {line && (
          <div className="cx-qty-pill" onClick={e => e.stopPropagation()}>
            <button type="button" aria-label="Remove one" onClick={() => onChangeLine(lineKey, -1)}>
              {line.quantity === 1 ? <Icon.Trash width={18} height={18} /> : <Icon.Minus width={18} height={18} />}
            </button>
            <strong>{line.quantity}</strong>
            <button type="button" aria-label="Add one" onClick={() => onChangeLine(lineKey, 1)}>
              <Icon.Plus width={18} height={18} />
            </button>
          </div>
        )}
      </div>
    </div>
  );
}

export function MenuView({ dishes, images, categoryMeta = CATEGORY_META, topDishKeys, categorySlug, cart, locked, go, onQuickAdd, onChangeLine }: Props) {
  const [lang] = useLang();
  const [dietFilter, setDietFilter] = useState<'all' | DietaryTag>('all');
  const popularSet = topDishKeys && topDishKeys.length > 0 ? new Set(topDishKeys) : POPULAR_KEYS;
  const activeMeta = categoryMeta.length > 0 ? categoryMeta : CATEGORY_META;
  const activeCat = categoryFromSlug(categorySlug, activeMeta);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const prevSlugRef = useRef<string | undefined>(categorySlug);

  useEffect(() => {
    const prev = prevSlugRef.current;
    prevSlugRef.current = categorySlug;
    if (prev && categorySlug && prev !== categorySlug) {
      setDietFilter('all');
    }
  }, [categorySlug]);

  useEffect(() => {
    if (activeCat) {
      tabRefs.current[activeCat.slug]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [activeCat]);

  const countForTag = (listToCount: Dish[], tag: DietaryTag) =>
    listToCount.filter(d => d.variants.some(v => (v.dietary_tags ?? []).includes(tag))).length;

  // Dedicated Category Hub (/menu): click any category card to open its own page (/menu/:slug)
  if (!activeCat) {
    const liveCategoryCount = activeMeta.length;
    const globalMatches = dietFilter === 'all'
      ? []
      : dishes.filter(d => d.variants.some(v => (v.dietary_tags ?? []).includes(dietFilter)));
    return (
      <>
        <div className="cx-page-title">
          <h1>{t(lang, 'menuCategories')}</h1>
        </div>
        <p className="cx-muted cx-lead">
          {lang === 'tr'
            ? `İstanbul fine-dining mutfağımızdan ${liveCategoryCount} özel kategoriyi keşfedin. Tüm tabakları görmek için bir kategori seçin.`
            : `Explore our ${liveCategoryCount} curated Istanbul dining categories. Select any category to view its full plate list.`}
        </p>

        <div className="cx-diet-bar" role="group" aria-label="Dietary filters">
          <button
            type="button"
            aria-pressed={dietFilter === 'all'}
            className={dietFilter === 'all' ? 'cx-diet-pill is-active' : 'cx-diet-pill'}
            onClick={() => setDietFilter('all')}
          >
            {t(lang, 'all')} ({dishes.length})
          </button>
          {FILTER_TAGS.map(tag => {
            const count = countForTag(dishes, tag);
            return (
              <button
                key={tag}
                type="button"
                aria-pressed={dietFilter === tag}
                className={`cx-diet-pill${dietFilter === tag ? ' is-active' : ''}${count === 0 ? ' is-empty' : ''}`}
                onClick={() => setDietFilter(prev => (prev === tag ? 'all' : tag))}
              >
                {DIETARY_LABELS[tag][lang]} ({count})
              </button>
            );
          })}
        </div>

        {dietFilter !== 'all' ? (
          <>
            <div className="cx-section-head" style={{ marginTop: 8 }}>
              <h2>
                {DIETARY_LABELS[dietFilter][lang]} ({globalMatches.length})
              </h2>
              <button type="button" className="cx-link" onClick={() => setDietFilter('all')}>
                {lang === 'tr' ? 'Filtreyi temizle' : 'Clear filter'}
              </button>
            </div>
            {globalMatches.length === 0 ? (
              <div className="cx-empty">
                {lang === 'tr'
                  ? `${DIETARY_LABELS[dietFilter].tr} yemek bulunmuyor.`
                  : `No ${DIETARY_LABELS[dietFilter].en} dishes found on the menu.`}
              </div>
            ) : (
              <div className="cx-dish-grid">
                {globalMatches.map(dish => (
                  <DishRow
                    key={dish.itemKey}
                    dish={dish}
                    images={images}
                    popularSet={popularSet}
                    cart={cart}
                    locked={locked}
                    go={go}
                    onQuickAdd={onQuickAdd}
                    onChangeLine={onChangeLine}
                  />
                ))}
              </div>
            )}
          </>
        ) : (
          <div className="cx-hub-grid">
            {activeMeta.map(cat => {
              const list = dishes.filter(d => d.category === cat.category);
              const minPrice = list.length > 0 ? Math.min(...list.flatMap(d => d.variants.map(v => v.price))) : null;
              const img =
                images.categories?.[cat.category]
                ?? (list[0] ? resolveItemImage(images, list[0].variants[0]) : undefined)
                ?? images.hero
                ?? '/hero-craft.jpg';
              return (
                <button
                  key={cat.slug}
                  type="button"
                  className="cx-hub-card"
                  onClick={() => go(`/menu/${cat.slug}`)}
                >
                  <span className="cx-hub-img" style={backgroundStyle(img)} />
                  <span className="cx-hub-body">
                    <strong>{localizeCategoryLabel(cat.label, lang)}</strong>
                    {cat.blurb && <small>{localizeCategoryBlurb(cat.blurb, lang)}</small>}
                    <span className="cx-hub-meta">
                      <span>{list.length} {lang === 'tr' ? 'tabak' : (list.length === 1 ? 'plate' : 'plates')}</span>
                      <span>{minPrice !== null ? `${t(lang, 'from')} ${money(minPrice)}` : (lang === 'tr' ? 'Yakında' : 'Coming soon')}</span>
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        )}
      </>
    );
  }

  // Dedicated Category Page (/menu/:slug)
  const rawList = dishes.filter(d => d.category === activeCat.category);
  const list = dietFilter === 'all'
    ? rawList
    : rawList.filter(d => d.variants.some(v => (v.dietary_tags ?? []).includes(dietFilter)));
  const heroImg =
    images.categories?.[activeCat.category] ??
    (rawList[0] ? resolveItemImage(images, rawList[0].variants[0]) : undefined) ??
    images.hero ??
    '/hero-craft.jpg';

  return (
    <>
      <div className="cx-tabs" role="tablist" aria-label="Menu categories">
        <button type="button" className="cx-tab" onClick={() => go('/menu')}>
          {t(lang, 'all')}
        </button>
        {activeMeta.map(cat => (
          <button
            key={cat.slug}
            ref={el => {
              tabRefs.current[cat.slug] = el;
            }}
            type="button"
            role="tab"
            aria-selected={activeCat.slug === cat.slug}
            className={`cx-tab ${activeCat.slug === cat.slug ? 'active' : ''}`}
            onClick={() => go(`/menu/${cat.slug}`)}
          >
            {localizeCategoryLabel(cat.label, lang).toLocaleUpperCase(lang === 'tr' ? 'tr-TR' : 'en-US')}
          </button>
        ))}
      </div>

      <div className="cx-cat-banner" style={backgroundStyle(heroImg)}>
        <div>
          <h2>{localizeCategoryLabel(activeCat.label, lang)}</h2>
          {activeCat.blurb && <p>{localizeCategoryBlurb(activeCat.blurb, lang)}</p>}
        </div>
      </div>

      <div className="cx-diet-bar" role="group" aria-label="Dietary filters">
        <button
          type="button"
          aria-pressed={dietFilter === 'all'}
          className={dietFilter === 'all' ? 'cx-diet-pill is-active' : 'cx-diet-pill'}
          onClick={() => setDietFilter('all')}
        >
          {t(lang, 'all')} ({rawList.length})
        </button>
        {FILTER_TAGS.map(tag => {
          const count = countForTag(rawList, tag);
          return (
            <button
              key={tag}
              type="button"
              aria-pressed={dietFilter === tag}
              className={`cx-diet-pill${dietFilter === tag ? ' is-active' : ''}${count === 0 ? ' is-empty' : ''}`}
              onClick={() => setDietFilter(prev => (prev === tag ? 'all' : tag))}
            >
              {DIETARY_LABELS[tag][lang]} ({count})
            </button>
          );
        })}
      </div>

      {list.length === 0 ? (
        <div className="cx-empty">
          {dietFilter === 'all' ? (
            'No dishes available in this category yet.'
          ) : (
            <>
              <p>
                {lang === 'tr'
                  ? `${localizeCategoryLabel(activeCat.label, lang)} kategorisinde ${DIETARY_LABELS[dietFilter].tr} yemek bulunmuyor.`
                  : `No ${DIETARY_LABELS[dietFilter].en} dishes in ${activeCat.label}.`}
              </p>
              <div className="cx-empty-actions">
                <button type="button" className="cx-diet-pill is-active" onClick={() => setDietFilter('all')}>
                  {lang === 'tr'
                    ? `Tüm ${localizeCategoryLabel(activeCat.label, lang)} (${rawList.length})`
                    : `Show all ${activeCat.label} (${rawList.length})`}
                </button>
                {countForTag(dishes, dietFilter) > 0 && (
                  <button type="button" className="cx-diet-pill" onClick={() => go('/menu')}>
                    {lang === 'tr'
                      ? `Tüm ${DIETARY_LABELS[dietFilter].tr} yemekleri gör (${countForTag(dishes, dietFilter)})`
                      : `See all ${DIETARY_LABELS[dietFilter].en} dishes (${countForTag(dishes, dietFilter)})`}
                  </button>
                )}
              </div>
            </>
          )}
        </div>
      ) : (
        <div className="cx-dish-grid">
          {list.map(dish => (
            <DishRow
              key={dish.itemKey}
              dish={dish}
              images={images}
              popularSet={popularSet}
              cart={cart}
              locked={locked}
              go={go}
              onQuickAdd={onQuickAdd}
              onChangeLine={onChangeLine}
            />
          ))}
        </div>
      )}
    </>
  );
}
