import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import QRCode from 'qrcode';
import { io } from 'socket.io-client';
import type { CustomerSubView } from '../../main';
import { ApiError, apiFetch } from '../../shared/api';
import { addonServingGrams, generateRequestId, money, scaleAddonNutrition } from '../../shared/format';
import type { CartLine, CategoryConfig, MenuAddon, MenuImages, MenuVariant, TableState } from '../../shared/types';
import { CartView } from './CartView';
import { CustomerLayout, type CxTab } from './CustomerLayout';
import { DishView } from './DishView';
import { HomeView } from './HomeView';
import { MealBuilder } from './MealBuilder';
import { MenuView } from './MenuView';
import { OrdersView } from './OrdersView';
import { buildCategoryMeta, categoryFromSlug, groupDishes } from './dishes';

function getOrCreateDeviceId(): string {
  const key = 'dinecraft.device.id';
  let existing = sessionStorage.getItem(key);
  if (!existing) {
    existing = generateRequestId();
    sessionStorage.setItem(key, existing);
  }
  return existing;
}

function cartStorageKey(qrToken: string) {
  return `dinecraft.cart.${qrToken}`;
}

function loadCart(qrToken: string): CartLine[] {
  try {
    const raw = sessionStorage.getItem(cartStorageKey(qrToken));
    const parsed = raw ? JSON.parse(raw) : [];
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

type Props = {
  tableCode: string;
  subView: CustomerSubView;
  onNavigate: (path: string) => void;
};

export function CustomerPage({ tableCode, subView, onNavigate }: Props) {
  const [deviceId] = useState<string>(() => getOrCreateDeviceId());
  const [images, setImages] = useState<MenuImages>({});
  const [topDishKeys, setTopDishKeys] = useState<string[]>([]);
  const [categoriesCfg, setCategoriesCfg] = useState<CategoryConfig[]>([]);
  const [craftStylesCfg, setCraftStylesCfg] = useState<CategoryConfig[]>([]);
  const [addonSectionsCfg, setAddonSectionsCfg] = useState<CategoryConfig[]>([]);
  const [table, setTable] = useState<TableState | null>(null);
  const [qrExpired, setQrExpired] = useState(false);
  const [renewedQrToken, setRenewedQrToken] = useState<string | null>(null);
  const [renewedQrSvg, setRenewedQrSvg] = useState('');
  const [menu, setMenu] = useState<MenuVariant[]>([]);
  const [addons, setAddons] = useState<MenuAddon[]>([]);
  const [joinedSession, setJoinedSession] = useState<string | null>(() =>
    sessionStorage.getItem(`dinecraft.joined.${tableCode}`)
  );
  const [sessionEndedNotice, setSessionEndedNotice] = useState(false);
  const [justPaidOnline, setJustPaidOnline] = useState(false);
  const [justConfirmed, setJustConfirmed] = useState(false);
  const [cart, setCart] = useState<CartLine[]>(() => loadCart(tableCode));
  const [error, setError] = useState('');
  const [busy, setBusy] = useState(false);
  const [deletingOrderId, setDeletingOrderId] = useState<string | null>(null);
  const [now, setNow] = useState(Date.now());
  const requestIdRef = useRef<string | null>(null);
  const retryFnRef = useRef<(() => void) | null>(null);

  const basePath = `/table/${encodeURIComponent(tableCode)}`;
  const go = useCallback((path: string) => onNavigate(`${basePath}${path}`), [onNavigate, basePath]);

  const markQrExpired = useCallback(
    (replacementToken?: unknown) => {
      setQrExpired(true);
      setTable(null);
      setCart([]);
      sessionStorage.removeItem(cartStorageKey(tableCode));
      sessionStorage.removeItem(`dinecraft.joined.${tableCode}`);
      setJoinedSession(null);
      requestIdRef.current = null;
      if (typeof replacementToken === 'string' && replacementToken.trim() && replacementToken !== tableCode) {
        setRenewedQrToken(replacementToken);
      }
    },
    [tableCode]
  );

  const loadData = useCallback(async () => {
    setError('');
    try {
      const [tableData, menuData, addonData, cfgData] = await Promise.all([
        apiFetch<TableState>(`/api/table/${encodeURIComponent(tableCode)}`),
        apiFetch<MenuVariant[]>('/api/menu'),
        apiFetch<MenuAddon[]>('/api/addons'),
        apiFetch<{
          images?: MenuImages;
          topDishKeys?: string[];
          categories?: CategoryConfig[];
          craftStyles?: CategoryConfig[];
          addonSections?: CategoryConfig[];
        }>('/api/customer-config').catch(() => null)
      ]);
      setTable(tableData);
      setQrExpired(false);
      setRenewedQrToken(null);
      setRenewedQrSvg('');
      setMenu(menuData);
      setAddons(addonData);
      if (cfgData?.images) setImages(cfgData.images);
      if (Array.isArray(cfgData?.topDishKeys)) setTopDishKeys(cfgData.topDishKeys);
      if (Array.isArray(cfgData?.categories)) setCategoriesCfg(cfgData.categories);
      if (Array.isArray(cfgData?.craftStyles)) setCraftStylesCfg(cfgData.craftStyles);
      if (Array.isArray(cfgData?.addonSections)) setAddonSectionsCfg(cfgData.addonSections);
      retryFnRef.current = null;
    } catch (err) {
      if (err instanceof ApiError && err.status === 410) {
        markQrExpired(err.data?.replacementQrToken);
        return;
      }
      setError(err instanceof Error ? err.message : 'Unable to connect to DineCraft.');
      retryFnRef.current = () => {
        void loadData();
      };
    }
  }, [tableCode, markQrExpired]);

  useEffect(() => {
    const controller = new AbortController();
    fetch('/menu-images.json', { signal: controller.signal, cache: 'no-cache' })
      .then(res => (res.ok ? res.json() : {}))
      .then(cfg => {
        if (cfg && !controller.signal.aborted) {
          setImages(prev => (Object.keys(prev).length > 0 ? prev : cfg));
        }
      })
      .catch(() => {
        /* Keep built-in photos if configuration is unavailable. */
      });
    return () => controller.abort();
  }, []);

  useEffect(() => {
    void loadData();
    const socket = io();
    socket.on('connect', () => {
      socket.emit('subscribe:table', tableCode);
      void loadData();
    });
    socket.on('table:changed', () => {
      void loadData();
    });
    socket.on('qr:expired', (payload?: { replacementQrToken?: string }) => {
      markQrExpired(payload?.replacementQrToken);
    });
    socket.on('menu:changed', () => {
      void loadData();
    });
    return () => {
      socket.disconnect();
    };
  }, [tableCode, loadData, markQrExpired]);

  useEffect(() => {
    if (!qrExpired) {
      setRenewedQrSvg('');
      return;
    }
    if (!renewedQrToken) {
      const slugGuess = tableCode.replace(/-[0-9a-f]{8}$/i, '');
      if (slugGuess) {
        apiFetch<{ currentQrToken?: string }>(`/api/ipad/${encodeURIComponent(slugGuess)}`)
          .then(data => {
            if (data?.currentQrToken && data.currentQrToken !== tableCode) {
              setRenewedQrToken(data.currentQrToken);
            }
          })
          .catch(() => {
            /* ignore fallback errors */
          });
      }
      return;
    }
    let mounted = true;
    const nextUrl = `${window.location.origin}/table/${encodeURIComponent(renewedQrToken)}`;
    QRCode.toString(nextUrl, { type: 'svg', margin: 2, width: 240 })
      .then(output => {
        if (mounted) setRenewedQrSvg(output);
      })
      .catch(() => {
        if (mounted) setRenewedQrSvg('');
      });
    return () => {
      mounted = false;
    };
  }, [qrExpired, renewedQrToken, tableCode]);

  useEffect(() => {
    const timer = setInterval(() => setNow(Date.now()), 1000);
    return () => clearInterval(timer);
  }, []);

  useEffect(() => {
    if (subView.kind !== 'orders') setJustConfirmed(false);
  }, [subView.kind]);

  useEffect(() => {
    if (!table) return;
    if (!table.session) {
      if (joinedSession) {
        sessionStorage.removeItem(cartStorageKey(tableCode));
        sessionStorage.removeItem(`dinecraft.joined.${tableCode}`);
        setJoinedSession(null);
        setCart([]);
        requestIdRef.current = null;
        setSessionEndedNotice(true);
      }
      return;
    }
    if (joinedSession !== table.session) {
      sessionStorage.setItem(`dinecraft.joined.${tableCode}`, table.session);
      setJoinedSession(table.session);
    }
  }, [table, joinedSession, tableCode]);

  useEffect(() => {
    if (!qrExpired) {
      sessionStorage.setItem(cartStorageKey(tableCode), JSON.stringify(cart));
    }
  }, [cart, tableCode, qrExpired]);

  const orderingLocked = Boolean(table?.paymentConfirmedAt);
  const allOrdersReady = Boolean(table && table.orders.length > 0 && table.orders.every(o => Boolean(o.ready_at)));
  const mainDishes = useMemo(() => groupDishes(menu.filter(m => !m.craft_base)), [menu]);
  const dishes = useMemo(() => groupDishes(menu), [menu]);
  const categoryMeta = useMemo(() => buildCategoryMeta(categoriesCfg, mainDishes), [categoriesCfg, mainDishes]);

  const cartTotals = useMemo(
    () =>
      cart.reduce(
        (acc, line) => ({
          count: acc.count + line.quantity,
          price: acc.price + line.unitPrice * line.quantity
        }),
        { count: 0, price: 0 }
      ),
    [cart]
  );

  function addCraftedPlateToCart(variant: MenuVariant, selectedAddons: MenuAddon[], qty: number) {
    requestIdRef.current = null;
    setSessionEndedNotice(false);
    const addonIds = selectedAddons.map(a => a.id).sort((a, b) => a - b);
    const addonSelections = selectedAddons.map(a => ({ id: a.id, grams: addonServingGrams(a) }));
    const key = `plate:${variant.id}:${addonIds.join(',')}`;
    const addonPrice = selectedAddons.reduce((s, a) => s + a.price, 0);
    const addonCal = selectedAddons.reduce((s, a) => s + a.calories, 0);
    const addonProt = selectedAddons.reduce((s, a) => s + a.protein_g, 0);
    const addonFiber = selectedAddons.reduce((s, a) => s + a.fiber_g, 0);
    const addonsLabel = selectedAddons.map(a => `${a.name} (${addonServingGrams(a)}g)`).join(', ');

    setCart(prev => {
      const existing = prev.find(l => l.key === key);
      if (existing) {
        return prev.map(l => (l.key === key ? { ...l, quantity: Math.min(30, l.quantity + qty) } : l));
      }
      return [
        ...prev,
        {
          key,
          variantId: variant.id,
          name: variant.name,
          size: variant.size,
          unitPrice: variant.price + addonPrice,
          calories: variant.calories + addonCal,
          proteinG: variant.protein_g + addonProt,
          fiberG: variant.fiber_g + addonFiber,
          quantity: Math.min(30, qty),
          addonIds: addonIds.length ? addonIds : undefined,
          addonSelections: addonSelections.length ? addonSelections : undefined,
          addonsLabel: addonsLabel || undefined
        }
      ];
    });
  }

  function addMealToCart(
    selectedVariants: MenuVariant[],
    selectedSelections: { addon: MenuAddon; grams: number }[],
    mealLabel: string
  ) {
    requestIdRef.current = null;
    setSessionEndedNotice(false);
    const batchTag = `${mealLabel} #${Date.now().toString().slice(-4)}`;
    const scaledTotals = selectedSelections.reduce(
      (acc, { addon, grams }) => {
        const s = scaleAddonNutrition(addon, grams);
        return {
          price: acc.price + s.price,
          calories: acc.calories + s.calories,
          proteinG: acc.proteinG + s.proteinG,
          fiberG: acc.fiberG + s.fiberG
        };
      },
      { price: 0, calories: 0, proteinG: 0, fiberG: 0 }
    );
    const addonIds = selectedSelections.map(({ addon }) => addon.id);
    const addonSelections = selectedSelections.map(({ addon, grams }) => ({ id: addon.id, grams }));
    const addonsLabel = selectedSelections.map(({ addon, grams }) => `${addon.name} (${grams}g)`).join(', ');

    setCart(prev => [
      ...prev,
      ...selectedVariants.map((variant, idx) => ({
        key: `meal:${batchTag}:${variant.id}:${idx}`,
        variantId: variant.id,
        name: variant.name,
        size: variant.size,
        unitPrice: variant.price + (idx === 0 ? scaledTotals.price : 0),
        calories: variant.calories + (idx === 0 ? scaledTotals.calories : 0),
        proteinG: variant.protein_g + (idx === 0 ? scaledTotals.proteinG : 0),
        fiberG: variant.fiber_g + (idx === 0 ? scaledTotals.fiberG : 0),
        quantity: 1,
        mealGroup: batchTag,
        addonIds: idx === 0 && addonIds.length ? addonIds : undefined,
        addonSelections: idx === 0 && addonSelections.length ? addonSelections : undefined,
        addonsLabel: idx === 0 && addonsLabel ? addonsLabel : undefined
      }))
    ]);
  }

  function changeLineQty(lineKey: string, delta: number) {
    requestIdRef.current = null;
    setCart(prev =>
      prev
        .map(line => (line.key === lineKey ? { ...line, quantity: Math.min(30, line.quantity + delta) } : line))
        .filter(line => line.quantity > 0)
    );
  }

  async function placeOrder() {
    if (!cart.length || qrExpired) return;
    const submit = async () => {
      setBusy(true);
      setError('');
      try {
        requestIdRef.current ??= generateRequestId();
        await apiFetch<void>(`/api/table/${encodeURIComponent(tableCode)}/orders`, {
          method: 'POST',
          body: {
            sessionId: joinedSession ?? table?.session ?? null,
            deviceId,
            requestId: requestIdRef.current,
            items: cart.map(line => ({
              id: line.variantId,
              quantity: line.quantity,
              mealGroup: line.mealGroup ?? null,
              addonIds: line.addonIds ?? [],
              addonSelections: line.addonSelections
            }))
          }
        });
        requestIdRef.current = null;
        setCart([]);
        sessionStorage.removeItem(cartStorageKey(tableCode));
        retryFnRef.current = null;
        setJustConfirmed(true);
        await loadData();
        go('/orders');
      } catch (err) {
        if (err instanceof ApiError && (err.status === 409 || err.status === 410)) {
          requestIdRef.current = null;
          setCart([]);
          sessionStorage.removeItem(cartStorageKey(tableCode));
          if (err.status === 410) {
            markQrExpired(err.data?.replacementQrToken);
            return;
          }
          setSessionEndedNotice(true);
          await loadData();
        }
        setError(err instanceof Error ? err.message : 'Could not place order.');
        retryFnRef.current = () => {
          void submit();
        };
      } finally {
        setBusy(false);
      }
    };
    await submit();
  }

  async function deleteMyOrder(orderId: string) {
    if (!table?.session) return;
    setDeletingOrderId(orderId);
    setError('');
    try {
      await apiFetch<void>(`/api/table/${encodeURIComponent(tableCode)}/orders/${orderId}`, {
        method: 'DELETE',
        body: { sessionId: table.session, deviceId }
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not delete order.');
    } finally {
      setDeletingOrderId(null);
    }
  }

  async function payWithApplePayDemo() {
    if (!joinedSession) return;
    setBusy(true);
    setError('');
    try {
      const res = await apiFetch<{ closed?: boolean; replacementQrToken?: string }>(
        `/api/table/${encodeURIComponent(tableCode)}/apple-pay-demo`,
        {
          method: 'POST',
          body: { sessionId: joinedSession }
        }
      );
      setJustPaidOnline(true);
      markQrExpired(res?.replacementQrToken);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Apple Pay simulation failed.');
    } finally {
      setBusy(false);
    }
  }

  async function requestBill(note: string) {
    if (!joinedSession) return;
    setBusy(true);
    setError('');
    try {
      await apiFetch<void>(`/api/table/${encodeURIComponent(tableCode)}/bill-request`, {
        method: 'POST',
        body: { sessionId: joinedSession, note }
      });
      await loadData();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not send bill request.');
      retryFnRef.current = () => {
        void requestBill(note);
      };
    } finally {
      setBusy(false);
    }
  }

  async function submitReview(review: {
    rating: number;
    foodRating: number;
    serviceRating: number;
    comment: string;
  }): Promise<boolean> {
    setBusy(true);
    setError('');
    try {
      await apiFetch<void>(`/api/table/${encodeURIComponent(tableCode)}/review`, {
        method: 'POST',
        body: { sessionId: joinedSession, ...review }
      });
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not submit review.');
      return false;
    } finally {
      setBusy(false);
    }
  }

  const subPage = subView.kind === 'dish' || subView.kind === 'cart';
  const activeTab: CxTab | null =
    subView.kind === 'home'
      ? 'home'
      : subView.kind === 'menu'
        ? 'menu'
        : subView.kind === 'craft'
          ? 'craft'
          : subView.kind === 'orders'
            ? 'orders'
            : null;

  function renderBody() {
    if (qrExpired) {
      return (
        <div className="cx-empty-state" style={{ maxWidth: 460 }}>
          <p className="cx-eyebrow">{justPaidOnline ? 'Payment complete · Session closed' : 'Session finished · Renewed QR ready'}</p>
          <h2>
            {renewedQrToken
              ? 'Scan the renewed QR code below for the next session.'
              : 'Please scan the renewed QR code on the table iPad.'}
          </h2>
          <p className="cx-muted">
            {justPaidOnline
              ? 'Your online payment settled the bill and closed this session automatically. New customers can scan the renewed QR code below.'
              : 'The previous dining session has finished. New customers can scan the renewed QR code below to start a new order.'}
          </p>
          {renewedQrSvg && (
            <div
              className="cx-qr-box"
              style={{ margin: '18px auto 12px', display: 'inline-block' }}
              dangerouslySetInnerHTML={{ __html: renewedQrSvg }}
            />
          )}
          {renewedQrToken && (
            <>
              <p className="cx-muted small" style={{ marginBottom: 14 }}>
                Renewed token: <code>{renewedQrToken}</code>
              </p>
              <a
                className="cx-cta inline"
                href={`/table/${encodeURIComponent(renewedQrToken)}`}
                onClick={e => {
                  e.preventDefault();
                  onNavigate(`/table/${encodeURIComponent(renewedQrToken)}`);
                }}
              >
                Open Renewed Menu
              </a>
            </>
          )}
        </div>
      );
    }
    if (!table) {
      return (
        <div className="cx-empty-state">
          <h2>Loading your menu...</h2>
          <p className="cx-muted">Opening {tableCode}.</p>
        </div>
      );
    }

    switch (subView.kind) {
      case 'home':
        return (
          <HomeView
            tableLabel={table.label}
            images={images}
            dishes={dishes}
            categoryMeta={categoryMeta}
            topDishKeys={topDishKeys}
            hasSession={Boolean(table.session)}
            billTotalMinor={table.totalMinor}
            go={go}
          />
        );
      case 'menu':
        return (
          <MenuView
            dishes={mainDishes}
            images={images}
            categoryMeta={categoryMeta}
            topDishKeys={topDishKeys}
            categorySlug={subView.category}
            cart={cart}
            locked={orderingLocked}
            go={go}
            onQuickAdd={variant => addCraftedPlateToCart(variant, [], 1)}
            onChangeLine={changeLineQty}
          />
        );
      case 'dish': {
        const dish = dishes.find(d => d.itemKey === subView.itemKey);
        if (!dish) {
          return (
            <div className="cx-empty-state">
              <h2>Dish not found</h2>
              <button type="button" className="cx-cta inline" onClick={() => go('/menu')}>
                Back to menu
              </button>
            </div>
          );
        }
        const slug = categoryFromSlug(dish.category.toLowerCase(), categoryMeta)?.slug ?? '';
        return (
          <DishView
            key={dish.itemKey}
            dish={dish}
            addons={addons}
            images={images}
            locked={orderingLocked}
            busy={busy}
            onBack={() => go(slug ? `/menu/${slug}` : '/menu')}
            onAdd={(variant, selectedAddons, quantity) => {
              addCraftedPlateToCart(variant, selectedAddons, quantity);
              go(slug ? `/menu/${slug}` : '/menu');
            }}
          />
        );
      }
      case 'craft':
        return (
          <MealBuilder
            menu={menu}
            addons={addons}
            craftStyles={craftStylesCfg}
            addonSections={addonSectionsCfg}
            images={images}
            busy={busy || orderingLocked}
            onAddMeal={addMealToCart}
          />
        );
      case 'cart':
        return (
          <CartView
            cart={cart}
            menu={menu}
            images={images}
            busy={busy}
            locked={orderingLocked}
            onBack={() => go('/menu')}
            onChangeQty={changeLineQty}
            onPlace={() => void placeOrder()}
            onBrowse={() => go('/menu')}
          />
        );
      case 'orders':
        return (
          <OrdersView
            table={table}
            deviceId={deviceId}
            now={now}
            justConfirmed={justConfirmed}
            busy={busy}
            deletingOrderId={deletingOrderId}
            orderingLocked={orderingLocked}
            allOrdersReady={allOrdersReady}
            onDelete={id => void deleteMyOrder(id)}
            onRequestBill={note => void requestBill(note)}
            onApplePay={() => void payWithApplePayDemo()}
            onSubmitReview={submitReview}
            go={go}
          />
        );
      default:
        return null;
    }
  }

  const showCartPill = !subPage && subView.kind !== 'craft' && cart.length > 0 && !qrExpired;

  return (
    <CustomerLayout
      tableCode={tableCode}
      tableLabel={table?.label}
      cartCount={cartTotals.count}
      ordersCount={table?.orders.length ?? 0}
      activeTab={activeTab}
      subPage={subPage}
      onNavigate={onNavigate}
    >
      {error && (
        <div className="cx-banner err" role="alert">
          <span>{error}</span>
          <button
            type="button"
            className="cx-retry"
            onClick={() => (retryFnRef.current ? retryFnRef.current() : void loadData())}
          >
            Retry
          </button>
        </div>
      )}

      {sessionEndedNotice && !table?.session && (
        <div className="cx-banner ok" role="status">
          Your previous dining session has closed and your cart has been reset.
        </div>
      )}

      {renderBody()}

      {showCartPill && (
        <button type="button" className="cx-cartbar" onClick={() => go('/cart')}>
          <span>
            View cart · {cartTotals.count} {cartTotals.count === 1 ? 'item' : 'items'}
          </span>
          <strong>{money(cartTotals.price)}</strong>
        </button>
      )}
    </CustomerLayout>
  );
}
