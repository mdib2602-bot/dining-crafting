import { useRef, useState } from 'react';
import { backgroundStyle, money, resolveItemImage } from '../../shared/format';
import type { MenuImages } from '../../shared/types';
import { Icon } from './CxIcons';
import { CATEGORY_META, POPULAR_KEYS, type Dish } from './dishes';

type Props = {
  tableLabel?: string;
  images: MenuImages;
  dishes: Dish[];
  hasSession: boolean;
  billTotalMinor: number;
  go: (path: string) => void;
};

export function HomeView({ tableLabel, images, dishes, hasSession, billTotalMinor, go }: Props) {
  const popular = dishes.filter(d => POPULAR_KEYS.has(d.itemKey)).slice(0, 6);
  const heroImage = images.hero ?? '/hero-craft.jpg';
  const [popIndex, setPopIndex] = useState(0);
  const totalPop = popular.length;
  const safePopIndex = totalPop > 0 ? ((popIndex % totalPop) + totalPop) % totalPop : 0;

  const spinPopular = (dir: -1 | 1) => {
    if (totalPop <= 1) return;
    setPopIndex(prev => (prev + dir + totalPop) % totalPop);
  };

  const dragStartRef = useRef<{ x: number; y: number } | null>(null);
  const didSwipeRef = useRef(false);

  const onSwipeStart = (x: number, y: number) => {
    dragStartRef.current = { x, y };
    didSwipeRef.current = false;
  };

  const onSwipeEnd = (x: number, y: number) => {
    const start = dragStartRef.current;
    dragStartRef.current = null;
    if (!start || totalPop <= 1) return;
    const dx = x - start.x;
    const dy = y - start.y;
    if (Math.abs(dx) > 28 && Math.abs(dx) > Math.abs(dy)) {
      didSwipeRef.current = true;
      spinPopular(dx < 0 ? 1 : -1);
    }
  };

  return (
    <>
      <div className="cx-hero" style={backgroundStyle(heroImage)}>
        <span className="cx-eyebrow-chip">{tableLabel ? `${tableLabel} · Welcome` : 'Welcome'}</span>
        <h1>
          Craft every plate <em>your way.</em>
        </h1>
        <p>Pick a dish, choose your size and fresh ingredients, and watch the nutrition update live.</p>
      </div>

      <div className="cx-actions">
        <button type="button" className="cx-action-card" onClick={() => go('/craft')}>
          <span className="cx-action-thumb" style={backgroundStyle(images.categories?.Pizza ?? heroImage)} />
          <span className="cx-action-text">
            <strong>Craft a Meal</strong>
            <small>Build your own plate, step by step</small>
          </span>
        </button>
        <button type="button" className="cx-action-card" onClick={() => go('/menu')}>
          <span className="cx-action-thumb" style={backgroundStyle(images.categories?.Sandwiches ?? heroImage)} />
          <span className="cx-action-text">
            <strong>Browse Menu</strong>
            <small>Pizza, sandwiches, sides and more</small>
          </span>
        </button>
      </div>

      {hasSession && (
        <button type="button" className="cx-bill-strip" onClick={() => go('/orders')}>
          <span>
            <small>Shared table bill</small>
            <strong>{money(billTotalMinor)}</strong>
          </span>
          <span className="cx-link">View orders</span>
        </button>
      )}

      <div className="cx-section">
        <div className="cx-section-head">
          <h2>Categories</h2>
          <button type="button" className="cx-link" onClick={() => go('/menu')}>
            View all
          </button>
        </div>
        <div className="cx-cat-row">
          {CATEGORY_META.map(cat => {
            const dish = dishes.find(d => d.category === cat.category);
            const img = images.categories?.[cat.category] ?? (dish ? resolveItemImage(images, dish.variants[0]) : heroImage);
            return (
              <button key={cat.slug} type="button" className="cx-cat" onClick={() => go(`/menu/${cat.slug}`)}>
                <span className="cx-cat-img" style={backgroundStyle(img)} />
                <span className="cx-cat-label">{cat.label}</span>
              </button>
            );
          })}
        </div>
      </div>

      {popular.length > 0 && (
        <div className="cx-section">
          <div className="cx-section-head">
            <h2>Popular right now</h2>
            {totalPop > 1 && (
              <div className="cx-pop-dots" role="tablist" aria-label="Spin popular dishes">
                {popular.map((dish, idx) => (
                  <button
                    key={dish.itemKey}
                    type="button"
                    role="tab"
                    aria-selected={safePopIndex === idx}
                    aria-label={`Spin to ${dish.name}`}
                    className={`cx-pop-dot${safePopIndex === idx ? ' active' : ''}`}
                    onClick={() => setPopIndex(idx)}
                  />
                ))}
              </div>
            )}
          </div>
          <div
            className="cx-spinner"
            onTouchStart={e => onSwipeStart(e.touches[0].clientX, e.touches[0].clientY)}
            onTouchEnd={e => onSwipeEnd(e.changedTouches[0].clientX, e.changedTouches[0].clientY)}
            onPointerDown={e => {
              if (e.pointerType === 'mouse') onSwipeStart(e.clientX, e.clientY);
            }}
            onPointerUp={e => {
              if (e.pointerType === 'mouse') onSwipeEnd(e.clientX, e.clientY);
            }}
          >
            {popular.map((dish, idx) => {
              const first = dish.variants[0];
              let diff = (idx - safePopIndex + totalPop) % totalPop;
              if (diff > totalPop / 2) diff -= totalPop;
              const posClass =
                diff === 0
                  ? 'is-center'
                  : diff === -1
                    ? 'is-left'
                    : diff === 1
                      ? 'is-right'
                      : 'is-back';
              return (
                <button
                  key={dish.itemKey}
                  type="button"
                  className={`cx-pop-card cx-spin-card ${posClass}`}
                  aria-hidden={posClass === 'is-back'}
                  tabIndex={posClass === 'is-back' ? -1 : 0}
                  onClick={() => {
                    if (didSwipeRef.current) {
                      didSwipeRef.current = false;
                      return;
                    }
                    if (diff !== 0) {
                      setPopIndex(idx);
                      return;
                    }
                    go(`/dish/${dish.itemKey}`);
                  }}
                >
                  <span className="cx-pop-img" style={backgroundStyle(resolveItemImage(images, first))} />
                  <strong>{dish.name}</strong>
                  <span className="cx-pop-meta">
                    <span>{money(first.price)}</span>
                    <span className="cx-mini-plus">
                      <Icon.Plus width={18} height={18} />
                    </span>
                  </span>
                </button>
              );
            })}
          </div>
        </div>
      )}

      <div className="cx-section">
        <div className="cx-section-head">
          <h2>How crafting works</h2>
        </div>
        <div className="cx-steps">
          <div className="cx-step-card">
            <span className="cx-step-num">1</span>
            <strong>Pick a plate</strong>
            <small>Choose from five sections of freshly made dishes.</small>
          </div>
          <div className="cx-step-card">
            <span className="cx-step-num">2</span>
            <strong>Make it yours</strong>
            <small>Select size and ingredients. Price and nutrition update live.</small>
          </div>
          <div className="cx-step-card">
            <span className="cx-step-num">3</span>
            <strong>Share one bill</strong>
            <small>Everyone at the table orders from their own phone.</small>
          </div>
        </div>
      </div>
    </>
  );
}
