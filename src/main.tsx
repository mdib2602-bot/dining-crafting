import { lazy, Suspense, useEffect, useState } from 'react';
import { createRoot } from 'react-dom/client';
import '../style.css';
import '../customer.css';
import { LanguageBridge } from './shared/i18n';

const AdminPage = lazy(() => import('./features/admin/AdminPage').then(m => ({ default: m.AdminPage })));
const AdministrationPage = lazy(() => import('./features/administration/AdministrationPage').then(m => ({ default: m.AdministrationPage })));
const CashierPage = lazy(() => import('./features/cashier/CashierPage').then(m => ({ default: m.CashierPage })));
const CustomerPage = lazy(() => import('./features/customer/CustomerPage').then(m => ({ default: m.CustomerPage })));
const TableIpadPage = lazy(() => import('./features/customer/TableIpadPage').then(m => ({ default: m.TableIpadPage })));
const KitchenPage = lazy(() => import('./features/kitchen/KitchenPage').then(m => ({ default: m.KitchenPage })));
const ChefDisplayPage = lazy(() => import('./features/kitchen/ChefDisplayPage').then(m => ({ default: m.ChefDisplayPage })));
const AttendanceQrPage = lazy(() => import('./features/staff/AttendanceQrPage').then(m => ({ default: m.AttendanceQrPage })));

export type CustomerSubView =
  | { kind: 'home' }
  | { kind: 'menu'; category?: string }
  | { kind: 'dish'; itemKey: string }
  | { kind: 'craft'; style?: string }
  | { kind: 'cart' }
  | { kind: 'orders' };

function matchCustomer(clean: string) {
  const m = /^\/table\/([a-zA-Z0-9_-]+)(?:\/(.*))?$/.exec(clean);
  if (!m) return null;
  const tableCode = m[1];
  const rest = (m[2] ?? '').split('/').filter(Boolean);
  const [a, b] = rest;
  let subView: CustomerSubView = { kind: 'home' };
  if (a === 'menu') subView = { kind: 'menu', category: b ? decodeURIComponent(b) : undefined };
  else if (a === 'dish' && b) subView = { kind: 'dish', itemKey: decodeURIComponent(b) };
  else if (a === 'craft') subView = { kind: 'craft', style: b ? decodeURIComponent(b) : undefined };
  else if (a === 'section' && b === 'meal-builder') subView = { kind: 'craft' };
  else if (a === 'section' && b) subView = { kind: 'menu', category: b };
  else if (a === 'cart') subView = { kind: 'cart' };
  else if (a === 'orders' || a === 'confirmation') subView = { kind: 'orders' };
  return { kind: 'customer' as const, tableCode, subView };
}

export type AdminTab = 'menu' | 'craft' | 'showcase' | 'tables' | 'staff';

function matchRoute(pathname: string) {
  const clean = pathname.replace(/\/+$/, '') || '/';
  if (clean === '/') {
    return { kind: 'customer' as const, tableCode: 'table-01', subView: { kind: 'home' } as CustomerSubView };
  }
  const customer = matchCustomer(clean);
  if (customer) return customer;
  const ipadMatch = /^\/ipad\/([a-zA-Z0-9_-]+)$/.exec(clean);
  if (ipadMatch) {
    return { kind: 'ipad' as const, tableSlug: ipadMatch[1] };
  }
  const attMatch = /^\/attendance\/([a-zA-Z0-9_-]+)$/.exec(clean);
  if (attMatch) {
    return { kind: 'attendance' as const, token: attMatch[1] };
  }
  if (clean === '/kitchen') return { kind: 'kitchen' as const };
  if (clean === '/kitchen/display' || clean === '/chef') return { kind: 'chef_display' as const };
  if (clean === '/cashier') return { kind: 'cashier' as const };
  if (clean === '/admin' || clean === '/admin/main-menu') return { kind: 'admin' as const, tab: 'menu' as AdminTab };
  if (clean === '/admin/craft-menu') return { kind: 'admin' as const, tab: 'craft' as AdminTab };
  if (clean === '/admin/top-dishes') return { kind: 'admin' as const, tab: 'showcase' as AdminTab };
  if (clean === '/admin/tables') return { kind: 'admin' as const, tab: 'tables' as AdminTab };
  if (clean === '/admin/staff') return { kind: 'admin' as const, tab: 'staff' as AdminTab };
  if (clean === '/administration') return { kind: 'administration' as const };
  return { kind: 'not_found' as const };
}

function RouteFallback() {
  return (
    <main className="customer">
      <article className="status-card">
        <p className="eyebrow">DINECRAFT</p>
        <h2>Loading...</h2>
      </article>
    </main>
  );
}

function RouterApp() {
  const [pathname, setPathname] = useState(() => window.location.pathname);

  useEffect(() => {
    const onPopState = () => setPathname(window.location.pathname);
    window.addEventListener('popstate', onPopState);
    return () => window.removeEventListener('popstate', onPopState);
  }, []);

  function navigate(nextPath: string) {
    if (nextPath !== window.location.pathname) {
      window.history.pushState(null, '', nextPath);
      setPathname(nextPath);
      window.scrollTo({ top: 0, behavior: 'smooth' });
    }
  }

  const route = matchRoute(pathname);

  const view = (() => {
    if (route.kind === 'customer') {
      return (
        <CustomerPage
          key={route.tableCode}
          tableCode={route.tableCode}
          subView={route.subView}
          onNavigate={navigate}
        />
      );
    }
    if (route.kind === 'ipad') {
      return <TableIpadPage key={route.tableSlug} tableSlug={route.tableSlug} onNavigate={navigate} />;
    }
    if (route.kind === 'attendance') {
      return <AttendanceQrPage key={route.token} token={route.token} />;
    }
    if (route.kind === 'kitchen') {
      return <KitchenPage onNavigate={navigate} />;
    }
    if (route.kind === 'chef_display') {
      return <ChefDisplayPage onNavigate={navigate} />;
    }
    if (route.kind === 'cashier') {
      return <CashierPage onNavigate={navigate} />;
    }
    if (route.kind === 'admin') {
      return <AdminPage initialTab={route.tab} onNavigate={navigate} />;
    }
    if (route.kind === 'administration') {
      return <AdministrationPage onNavigate={navigate} />;
    }
    return (
      <main className="customer">
        <article className="status-card">
          <p className="eyebrow">DINECRAFT</p>
          <h1>Page not found</h1>
          <p className="muted">Scan your table QR code or return to the table menu.</p>
          <a href="/table/table-01">Go to Table 01 menu</a>
        </article>
      </main>
    );
  })();

  return (
    <>
      <LanguageBridge />
      <Suspense fallback={<RouteFallback />}>{view}</Suspense>
    </>
  );
}

createRoot(document.getElementById('root')!).render(<RouterApp />);
