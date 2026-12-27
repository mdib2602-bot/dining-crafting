import { useRef, useState } from 'react';
import { backgroundStyle, money, resolveItemImage } from '../../shared/format';
import { localizeCategoryLabel, localizeVariantDesc, localizeVariantName, useLang } from '../../shared/i18n';
import type { MenuImages } from '../../shared/types';
import { Icon } from './CxIcons';
import { CATEGORY_META, POPULAR_KEYS, type CategoryMeta, type Dish } from './dishes';

type Props = {
  tableLabel?: string;
  images: MenuImages;
  dishes: Dish[];
  categoryMeta?: CategoryMeta[];
  topDishKeys?: string[];
  hasSession: boolean;
  billTotalMinor: number;
  go: (path: string) => void;
};

export function HomeView({ tableLabel, images, dishes, categoryMeta = CATEGORY_META, topDishKeys, hasSession, billTotalMinor, go }: Props) {
  const [lang] = useLang();
  const liveCategoryCount =
    categoryMeta.filter(cat => dishes.some(d => d.category === cat.category)).length || categoryMeta.length;
  const popular =
    topDishKeys && topDishKeys.length > 0
      ? topDishKeys
          .map(key => dishes.find(d => d.itemKey === key))
          .filter((d): d is Dish => Boolean(d))
      : dishes.filter(d => POPULAR_KEYS.has(d.itemKey));
  const heroImage = images.hero ?? '/hero-craft.jpg';
  const [popIndex, setPopIndex] = useState(0);
  const [turnDir, setTurnDir] = useState<'next' | 'prev'>('next');
  const totalPop = popular.length;
  const safePopIndex = totalPop > 0 ? ((popIndex % totalPop) + totalPop) % totalPop : 0;
  const activeDish = popular[safePopIndex];

  const stepPopular = (dir: -1 | 1) => {
    if (totalPop <= 1) return;
    setTurnDir(dir > 0 ? 'next' : 'prev');
    setPopIndex(prev => (prev + dir + totalPop) % totalPop);
  };

  const goToPopular = (idx: number) => {
    if (totalPop <= 1) return;
    setTurnDir(idx >= safePopIndex ? 'next' : 'prev');
    setPopIndex(((idx % totalPop) + totalPop) % totalPop);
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
    if (Math.abs(dx) > 24 && Math.abs(dx) > Math.abs(dy)) {
      didSwipeRef.current = true;
      stepPopular(dx < 0 ? 1 : -1);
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
        <button type="button" className="cx-action-card is-featured" onClick={() => go('/craft')}>
          <span className="cx-featured-pill">Chef&apos;s Atelier · Build Your Own</span>
          <span className="cx-action-thumb" style={backgroundStyle(images.categories?.Pizza ?? heroImage)} />
          <span className="cx-action-text">
            <strong>Craft Your Meal</strong>
            <small>Pick your base, proteins &amp; exact grams with live nutrition</small>
          </span>
          <span className="cx-featured-cta">Start Crafting →</span>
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
          {categoryMeta.map(cat => {
            const dish = dishes.find(d => d.category === cat.category);
            const img = images.categories?.[cat.category] ?? (dish ? resolveItemImage(images, dish.variants[0]) : heroImage);
            return (
              <button key={cat.slug} type="button" className="cx-cat" onClick={() => go(`/menu/${cat.slug}`)}>
                <span className="cx-cat-img" style={backgroundStyle(img)} />
                <span className="cx-cat-label">{localizeCategoryLabel(cat.label, lang)}</span>
              </button>
            );
          })}
        </div>
      </div>

      {popular.length > 0 && activeDish && (
        <div className="cx-section">
          <div className="cx-section-head">
            <h2>Popular right now</h2>
            <span className="cx-dial-counter">
              {safePopIndex + 1} / {totalPop}
            </span>
          </div>
          <div
            className="cx-single-stage"
            onTouchStart={e => onSwipeStart(e.touches[0].clientX, e.touches[0].clientY)}
            onTouchEnd={e => onSwipeEnd(e.changedTouches[0].clientX, e.changedTouches[0].clientY)}
            onPointerDown={e => {
              if (e.pointerType === 'mouse') onSwipeStart(e.clientX, e.clientY);
            }}
            onPointerUp={e => {
              if (e.pointerType === 'mouse') onSwipeEnd(e.clientX, e.clientY);
            }}
          >
            <div
              key={safePopIndex}
              role="button"
              tabIndex={0}
              className={`cx-pop-card cx-single-card turn-${turnDir}`}
              onClick={() => {
                if (didSwipeRef.current) {
                  didSwipeRef.current = false;
                  return;
                }
                stepPopular(1);
              }}
              onKeyDown={e => {
                if (e.key === 'Enter' || e.key === ' ') {
                  e.preventDefault();
                  stepPopular(1);
                }
              }}
            >
              <span
                className="cx-pop-img"
                style={backgroundStyle(resolveItemImage(images, activeDish.variants[0]))}
              />
              <span className="cx-single-hint">Tap or swipe card to switch</span>
              <strong>{localizeVariantName(activeDish.variants[0], lang)}</strong>
              <span className="cx-muted small">{localizeVariantDesc(activeDish.variants[0], lang)}</span>
              <span className="cx-pop-meta">
                <span>{money(activeDish.variants[0].price)}</span>
                <button
                  type="button"
                  className="cx-single-order-btn"
                  onClick={e => {
                    e.stopPropagation();
                    go(`/dish/${activeDish.itemKey}`);
                  }}
                >
                  Order
                  <Icon.Plus width={16} height={16} />
                </button>
              </span>
            </div>
          </div>
          {totalPop > 1 && (
            <div className="cx-cyl-nums" role="tablist" aria-label="Popular dishes">
              {popular.map((dish, idx) => (
                <button
                  key={dish.itemKey}
                  type="button"
                  role="tab"
                  aria-selected={safePopIndex === idx}
                  className={`cx-cyl-num${safePopIndex === idx ? ' active' : ''}`}
                  onClick={() => goToPopular(idx)}
                >
                  {idx + 1}
                </button>
              ))}
            </div>
          )}
        </div>
      )}

      <div className="cx-section">
        <div className="cx-section-head">
          <h2>How crafting works</h2>
        </div>
        <div className="cx-steps">
          <div className="cx-step-card">
            <span className="cx-step-num">01</span>
            <strong>Pick a plate</strong>
            <small>
              {lang === 'tr'
                ? `Taze hazırlanmış yemeklerden oluşan ${liveCategoryCount} kategoriden seçin.`
                : `Choose from ${liveCategoryCount} categories of freshly made dishes.`}
            </small>
          </div>
          <div className="cx-step-card">
            <span className="cx-step-num">02</span>
            <strong>Make it yours</strong>
            <small>Select size and ingredients. Price and nutrition update live.</small>
          </div>
          <div className="cx-step-card">
            <span className="cx-step-num">03</span>
            <strong>Share one bill</strong>
            <small>Everyone at the table orders from their own phone.</small>
          </div>
        </div>
      </div>
    </>
  );
}
