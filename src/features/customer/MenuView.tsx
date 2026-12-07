import { useEffect, useMemo, useRef, useState } from 'react';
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
  const initialCat = categoryFromSlug(categorySlug);
  const [activeSlug, setActiveSlug] = useState<string>(initialCat?.slug ?? CATEGORY_META[0].slug);
  const sectionRefs = useRef<Record<string, HTMLDivElement | null>>({});
  const tabRefs = useRef<Record<string, HTMLButtonElement | null>>({});
  const manualScrollUntilRef = useRef(0);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return dishes.filter(d => {
      if (!q) return true;
      return d.name.toLowerCase().includes(q) || d.description.toLowerCase().includes(q);
    });
  }, [dishes, query]);

  const jumpToCategory = (slug: string, behavior: ScrollBehavior = 'smooth') => {
    setActiveSlug(slug);
    manualScrollUntilRef.current = Date.now() + 700;
    const el = sectionRefs.current[slug];
    if (el) {
      el.scrollIntoView({ behavior, block: 'start' });
    }
    tabRefs.current[slug]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
  };

  useEffect(() => {
    const matched = categoryFromSlug(categorySlug);
    if (matched) {
      const timer = window.setTimeout(() => jumpToCategory(matched.slug, 'smooth'), 60);
      return () => window.clearTimeout(timer);
    }
  }, [categorySlug]);

  useEffect(() => {
    const onScroll = () => {
      if (Date.now() < manualScrollUntilRef.current) return;
      const offset = 165;
      let current = CATEGORY_META[0].slug;
      for (const cat of CATEGORY_META) {
        const el = sectionRefs.current[cat.slug];
        if (!el) continue;
        if (el.getBoundingClientRect().top <= offset) {
          current = cat.slug;
        }
      }
      setActiveSlug(prev => {
        if (prev !== current) {
          tabRefs.current[current]?.scrollIntoView({ behavior: 'smooth', inline: 'center', block: 'nearest' });
        }
        return current;
      });
    };
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  const sections = CATEGORY_META;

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
        {CATEGORY_META.map(cat => (
          <button
            key={cat.slug}
            ref={el => {
              tabRefs.current[cat.slug] = el;
            }}
            type="button"
            role="tab"
            aria-selected={activeSlug === cat.slug}
            className={`cx-tab ${activeSlug === cat.slug ? 'active' : ''}`}
            onClick={() => jumpToCategory(cat.slug)}
          >
            {cat.label.toUpperCase()}
          </button>
        ))}
      </div>

      {filtered.length === 0 && <div className="cx-empty">No dishes match your search.</div>}

      {sections.map(section => {
        const list = filtered.filter(d => d.category === section.category);
        if (!list.length) return null;
        return (
          <div
            className="cx-menu-section"
            key={section.slug}
            ref={el => {
              sectionRefs.current[section.slug] = el;
            }}
          >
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
