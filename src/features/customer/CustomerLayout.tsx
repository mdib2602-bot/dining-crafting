import type { ReactNode } from 'react';
import { t, useLang } from '../../shared/i18n';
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

const TABS: { key: CxTab; labelKey: 'tabHome' | 'tabMenu' | 'tabCraft' | 'tabOrders'; path: string; icon: (p: object) => ReactNode }[] = [
  { key: 'home', labelKey: 'tabHome', path: '', icon: Icon.Home },
  { key: 'menu', labelKey: 'tabMenu', path: '/menu', icon: Icon.Menu },
  { key: 'craft', labelKey: 'tabCraft', path: '/craft', icon: Icon.Craft },
  { key: 'orders', labelKey: 'tabOrders', path: '/orders', icon: Icon.Orders }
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
  const [lang, setLang] = useLang();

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
            <button
              type="button"
              className="cx-table-pill"
              aria-label="Switch language EN / TR"
              onClick={() => setLang(lang === 'en' ? 'tr' : 'en')}
              style={{ cursor: 'pointer', fontWeight: 700 }}
            >
              {lang === 'en' ? 'EN | TR' : 'TR | EN'}
            </button>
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
                <span>{t(lang, tab.labelKey)}</span>
              </button>
            );
          })}
        </nav>
      )}
    </div>
  );
}
