import { useEffect, useRef, useState } from 'react';
import { backgroundStyle, money, resolveItemImage } from '../../shared/format';
import type { CartLine, MenuImages, MenuVariant } from '../../shared/types';
import { Icon } from './CxIcons';
import { CATEGORY_META, POPULAR_KEYS, categoryFromSlug, dishInStock, type CategoryMeta, type Dish } from './dishes';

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
  const first = dish.variants[0];
  const inStock = dishInStock(dish);
  const lineKey = `plate:${first.id}:`;
  const line = cart.find(l => l.key === lineKey);
  const multiSize = dish.variants.length > 1;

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
          {!inStock && <span className="cx-tag out">Out of stock</span>}
          {popularSet.has(dish.itemKey) && <span className="cx-tag hot">Popular</span>}
        </div>
        <h3>{dish.name}</h3>
        <p className="cx-kcal">
          {first.calories} kcal · {first.protein_g}g protein
        </p>
        <p className="cx-price">
          {multiSize ? 'From ' : ''}
          {money(first.price)}
        </p>
        <span className="cx-craft-hint">{dish.category === 'Drinks' ? 'Choose size' : 'Choose size and ingredients'}</span>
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
  const popularSet = topDishKeys && topDishKeys.length > 0 ? new Set(topDishKeys) : POPULAR_KEYS;
  const activeMeta = categoryMeta.length > 0 ? categoryMeta : CATEGORY_META;
  const activeCat = categoryFromSlug(categorySlug, activeMeta);
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});

  useEffect(() => {
    if (activeCat) {
      tabRefs.current[activeCat.slug]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
    }
  }, [activeCat]);

  // Dedicated Category Hub (/menu): click any category card to open its own page (/menu/:slug)
  if (!activeCat) {
    return (
      <>
        <div className="cx-page-title">
          <h1>Menu Categories</h1>
        </div>
        <p className="cx-muted cx-lead">
          Explore our 10 curated Istanbul dining collections. Select any category to view its full plate list.
        </p>

        <div className="cx-hub-grid">
          {activeMeta.map(cat => {
            const list = dishes.filter(d => d.category === cat.category);
            if (!list.length) return null;
            const minPrice = Math.min(...list.flatMap(d => d.variants.map(v => v.price)));
            const img = images.categories?.[cat.category] ?? resolveItemImage(images, list[0].variants[0]) ?? images.hero ?? '/hero-craft.jpg';
            return (
              <button
                key={cat.slug}
                type="button"
                className="cx-hub-card"
                onClick={() => go(`/menu/${cat.slug}`)}
              >
                <span className="cx-hub-img" style={backgroundStyle(img)} />
                <span className="cx-hub-body">
                  <strong>{cat.label}</strong>
                  {cat.blurb && <small>{cat.blurb}</small>}
                  <span className="cx-hub-meta">
                    <span>{list.length} {list.length === 1 ? 'plate' : 'plates'}</span>
                    <span>From {money(minPrice)}</span>
                  </span>
                </span>
              </button>
            );
          })}
        </div>
      </>
    );
  }

  // Dedicated Category Page (/menu/:slug)
  const list = dishes.filter(d => d.category === activeCat.category);
  const heroImg =
    images.categories?.[activeCat.category] ??
    (list[0] ? resolveItemImage(images, list[0].variants[0]) : undefined) ??
    images.hero ??
    '/hero-craft.jpg';

  return (
    <>
      <div className="cx-subhead">
        <button type="button" className="cx-back static" aria-label="All categories" onClick={() => go('/menu')}>
          <Icon.Back />
        </button>
        <h1>{activeCat.label}</h1>
        <span className="cx-optional">{list.length}</span>
      </div>

      <div className="cx-tabs" role="tablist" aria-label="Menu categories">
        <button type="button" className="cx-tab" onClick={() => go('/menu')}>
          ALL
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
            {cat.label.toUpperCase()}
          </button>
        ))}
      </div>

      <div className="cx-cat-banner" style={backgroundStyle(heroImg)}>
        <div>
          <h2>{activeCat.label}</h2>
          {activeCat.blurb && <p>{activeCat.blurb}</p>}
        </div>
      </div>

      {list.length === 0 ? (
        <div className="cx-empty">No dishes available in this category yet.</div>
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
