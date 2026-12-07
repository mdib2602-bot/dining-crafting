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
  const [turnDir, setTurnDir] = useState<'next' | 'prev'>('next');
  const totalPop = popular.length;
  const safePopIndex = totalPop > 0 ? ((popIndex % totalPop) + totalPop) % totalPop : 0;
  const sliceAngle = totalPop > 0 ? 360 / totalPop : 360;
  const selectedPopular = popular[safePopIndex];

  const selectDial = (targetIdx: number, dir: 'next' | 'prev') => {
    if (totalPop <= 0) return;
    setTurnDir(dir);
    setPopIndex(((targetIdx % totalPop) + totalPop) % totalPop);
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
    if (Math.abs(dx) > 26 && Math.abs(dx) > Math.abs(dy)) {
      didSwipeRef.current = true;
      selectDial(dx < 0 ? safePopIndex + 1 : safePopIndex - 1, dx < 0 ? 'next' : 'prev');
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

      {popular.length > 0 && selectedPopular && (
        <div className="cx-section">
          <div className="cx-section-head">
            <h2>Popular right now</h2>
            <span className="cx-dial-counter">
              {safePopIndex + 1} / {totalPop}
            </span>
          </div>
          <div
            className="cx-dial-stage"
            onTouchStart={e => onSwipeStart(e.touches[0].clientX, e.touches[0].clientY)}
            onTouchEnd={e => onSwipeEnd(e.changedTouches[0].clientX, e.changedTouches[0].clientY)}
            onPointerDown={e => {
              if (e.pointerType === 'mouse') onSwipeStart(e.clientX, e.clientY);
            }}
            onPointerUp={e => {
              if (e.pointerType === 'mouse') onSwipeEnd(e.clientX, e.clientY);
            }}
          >
            <svg className="cx-dial-svg" viewBox="0 0 360 360" aria-label="Popular dishes ring selector">
              {popular.map((dish, idx) => {
                const startDeg = -90 + idx * sliceAngle;
                const endDeg = startDeg + sliceAngle;
                const startRad = (startDeg * Math.PI) / 180;
                const endRad = (endDeg * Math.PI) / 180;
                const midRad = (((startDeg + endDeg) / 2) * Math.PI) / 180;
                const rOuter = 174;
                const rInner = 114;
                const rLabel = (rOuter + rInner) / 2;
                const cx = 180;
                const cy = 180;
                const x1 = cx + rOuter * Math.cos(startRad);
                const y1 = cy + rOuter * Math.sin(startRad);
                const x2 = cx + rOuter * Math.cos(endRad);
                const y2 = cy + rOuter * Math.sin(endRad);
                const x3 = cx + rInner * Math.cos(endRad);
                const y3 = cy + rInner * Math.sin(endRad);
                const x4 = cx + rInner * Math.cos(startRad);
                const y4 = cy + rInner * Math.sin(startRad);
                const lx = cx + rLabel * Math.cos(midRad);
                const ly = cy + rLabel * Math.sin(midRad);
                const largeArc = sliceAngle > 180 ? 1 : 0;
                const d = [
                  `M ${x1} ${y1}`,
                  `A ${rOuter} ${rOuter} 0 ${largeArc} 1 ${x2} ${y2}`,
                  `L ${x3} ${y3}`,
                  `A ${rInner} ${rInner} 0 ${largeArc} 0 ${x4} ${y4}`,
                  'Z'
                ].join(' ');
                const isActive = idx === safePopIndex;

                return (
                  <g
                    key={dish.itemKey}
                    className={`cx-dial-seg${isActive ? ' active' : ''}`}
                    onClick={() => selectDial(idx, idx >= safePopIndex ? 'next' : 'prev')}
                  >
                    <path
                      d={d}
                      fill={isActive ? '#f59e0b' : idx % 2 === 0 ? '#181512' : '#24201a'}
                      stroke="#0a0907"
                      strokeWidth="3"
                    />
                    <text
                      x={lx}
                      y={ly}
                      textAnchor="middle"
                      dominantBaseline="central"
                      fill={isActive ? '#1e1608' : '#ffffff'}
                      fontSize="18"
                      fontWeight="800"
                    >
                      {idx + 1}
                    </text>
                  </g>
                );
              })}
            </svg>

            <button
              key={safePopIndex}
              type="button"
              className={`cx-dial-center turn-${turnDir}`}
              style={backgroundStyle(resolveItemImage(images, selectedPopular.variants[0]))}
              onClick={() => {
                if (didSwipeRef.current) {
                  didSwipeRef.current = false;
                  return;
                }
                go(`/dish/${selectedPopular.itemKey}`);
              }}
            >
              <span className="cx-dial-center-scrim" aria-hidden="true" />
              <span className="cx-dial-center-info">
                <strong>{selectedPopular.name}</strong>
                <span>{money(selectedPopular.variants[0].price)}</span>
              </span>
            </button>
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
