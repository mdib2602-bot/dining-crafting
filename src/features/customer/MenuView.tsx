import { useMemo, useState } from 'react';
import { backgroundStyle, money, resolveItemImage } from '../../shared/format';
import type { CartLine, MenuImages, MenuVariant } from '../../shared/types';
import { Icon } from './CxIcons';
import { CATEGORY_META, POPULAR_KEYS, categoryFromSlug, dishInStock, type Dish } from './dishes';

type Props = {
  dishes: Dish[];
  images: MenuImages;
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
  cart,
  locked,
  go,
  onQuickAdd,
  onChangeLine
}: {
  dish: Dish;
  images: MenuImages;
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
          {POPULAR_KEYS.has(dish.itemKey) && <span className="cx-tag hot">Popular</span>}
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

export function MenuView({ dishes, images, categorySlug, cart, locked, go, onQuickAdd, onChangeLine }: Props) {
  const [query, setQuery] = useState('');
  const [searchOpen, setSearchOpen] = useState(false);
  const activeCat = categoryFromSlug(categorySlug);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dishes.filter(d => {
      if (activeCat && d.category !== activeCat.category) return false;
      if (!q) return true;
      return d.name.toLowerCase().includes(q) || d.description.toLowerCase().includes(q);
    });
  }, [dishes, activeCat, query]);

  const sections = activeCat ? [activeCat] : CATEGORY_META;

  return (
    <>
      <div className="cx-page-title">
        <h1>Menu</h1>
        <button
          type="button"
          className="cx-icon-btn"
          aria-label="Search menu"
          onClick={() => setSearchOpen(v => !v)}
        >
          <Icon.Search />
        </button>
      </div>

      {searchOpen && (
        <input
          className="cx-search"
          autoFocus
          placeholder="Search dishes, ingredients..."
          value={query}
          onChange={e => setQuery(e.target.value)}
        />
      )}

      <div className="cx-tabs" role="tablist" aria-label="Menu sections">
        <button type="button" className={`cx-tab ${!activeCat ? 'active' : ''}`} onClick={() => go('/menu')}>
          All
        </button>
        {CATEGORY_META.map(cat => (
          <button
            key={cat.slug}
            type="button"
            className={`cx-tab ${activeCat?.slug === cat.slug ? 'active' : ''}`}
            onClick={() => go(`/menu/${cat.slug}`)}
          >
            {cat.label}
          </button>
        ))}
      </div>

      {filtered.length === 0 && <div className="cx-empty">No dishes match your search.</div>}

      {sections.map(section => {
        const list = filtered.filter(d => d.category === section.category);
        if (!list.length) return null;
        return (
          <div className="cx-menu-section" key={section.slug}>
            <div className="cx-menu-section-head">
              <h2>{section.label}</h2>
              <span>{section.blurb}</span>
            </div>
            <div className="cx-dish-grid">
              {list.map(dish => (
                <DishRow
                  key={dish.itemKey}
                  dish={dish}
                  images={images}
                  cart={cart}
                  locked={locked}
                  go={go}
                  onQuickAdd={onQuickAdd}
                  onChangeLine={onChangeLine}
                />
              ))}
            </div>
          </div>
        );
      })}
    </>
  );
}
