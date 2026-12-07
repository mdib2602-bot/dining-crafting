import type { ReactNode } from 'react';
import { Icon } from './CxIcons';

export type CxTab = 'home' | 'menu' | 'craft' | 'orders';

type Props = {
  tableCode: string;
  tableLabel?: string;
  cartCount: number;
  ordersCount: number;
  activeTab: CxTab | null;
  /** Sub pages (dish, cart) hide the top bar and tab bar like a native detail screen. */
  subPage?: boolean;
  onNavigate: (path: string) => void;
  children: ReactNode;
};

const TABS: { key: CxTab; label: string; path: string; icon: (p: object) => ReactNode }[] = [
  { key: 'home', label: 'Home', path: '', icon: Icon.Home },
  { key: 'menu', label: 'Menu', path: '/menu', icon: Icon.Menu },
  { key: 'craft', label: 'Craft', path: '/craft', icon: Icon.Craft },
  { key: 'orders', label: 'Orders', path: '/orders', icon: Icon.Orders }
];

export function CustomerLayout({
  tableCode,
  tableLabel,
  cartCount,
  ordersCount,
  activeTab,
  subPage,
  onNavigate,
  children
}: Props) {
  const base = `/table/${encodeURIComponent(tableCode)}`;

  return (
    <div className="cx">
      {!subPage && (
        <div className="cx-topbar">
          <a
            className="cx-brand"
            href={base}
            onClick={e => {
              e.preventDefault();
              onNavigate(base);
            }}
          >
            Dine<span>Craft</span>
          </a>
          <div className="cx-topbar-right">
            {tableLabel && <span className="cx-table-pill">{tableLabel}</span>}
            <button
              type="button"
              className="cx-icon-btn"
              aria-label={`Open cart (${cartCount} items)`}
              onClick={() => onNavigate(`${base}/cart`)}
            >
              <Icon.Bag />
              {cartCount > 0 && <span className="cx-badge">{cartCount}</span>}
            </button>
          </div>
        </div>
      )}

      <div className="cx-content">{children}</div>

      {!subPage && (
        <nav className="cx-tabbar" aria-label="Customer navigation">
          {TABS.map(tab => {
            const TabIcon = tab.icon as (p: object) => ReactNode;
            return (
              <button
                key={tab.key}
                type="button"
                className={`cx-tab-item ${activeTab === tab.key ? 'active' : ''}`}
                aria-current={activeTab === tab.key ? 'page' : undefined}
                onClick={() => onNavigate(`${base}${tab.path}`)}
              >
                <span className="cx-tab-icon">
                  <TabIcon />
                  {tab.key === 'orders' && ordersCount > 0 && <span className="cx-badge sm">{ordersCount}</span>}
                </span>
                <span>{tab.label}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
