import { useEffect, useState } from 'react';
import {
  localizeAddonName,
  localizeCategoryBlurb,
  localizeCategoryLabel,
  localizeSize,
  translateDishDescTr,
  translateDishNameTr
} from './culinaryTr';
import { applyTrToTextNode, restoreEnTextNode, type TextLike } from './trBridgeState';
import type { DietaryTag, MenuVariant } from './types';

export { applyTrToTextNode, localizeAddonName, localizeCategoryBlurb, localizeCategoryLabel, localizeSize, restoreEnTextNode, type TextLike };

export type Lang = 'en' | 'tr';

const STORAGE_KEY = 'dinecraft-lang';
const listeners = new Set<(lang: Lang) => void>();

export function getLang(): Lang {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    return saved === 'tr' ? 'tr' : 'en';
  } catch {
    return 'en';
  }
}

export function setLang(next: Lang) {
  try {
    localStorage.setItem(STORAGE_KEY, next);
  } catch {
    // ignore storage errors
  }
  for (const fn of listeners) fn(next);
}

export function useLang(): [Lang, (next: Lang) => void] {
  const [lang, setState] = useState<Lang>(() => getLang());
  useEffect(() => {
    const handler = (l: Lang) => setState(l);
    listeners.add(handler);
    return () => {
      listeners.delete(handler);
    };
  }, []);
  return [lang, setLang];
}

export const DIETARY_LABELS: Record<DietaryTag, { en: string; tr: string; short: string }> = {
  vegetarian: { en: 'Vegetarian', tr: 'Vejetaryen', short: 'V' },
  vegan: { en: 'Vegan', tr: 'Vegan', short: 'VG' },
  gluten_free: { en: 'Gluten-Free', tr: 'Glutensiz', short: 'GF' },
  spicy: { en: 'Spicy', tr: 'Acılı', short: '🌶' },
  halal: { en: 'Halal', tr: 'Helal', short: 'Halal' },
  contains_nuts: { en: 'Nuts', tr: 'Fıstık/Kuruyemiş', short: 'Nuts' },
  contains_dairy: { en: 'Dairy', tr: 'Süt Ürünü', short: 'Dairy' }
};

const DICT = {
  en: {
    tabHome: 'Home',
    tabMenu: 'Menu',
    tabCraft: 'Craft',
    tabOrders: 'Orders',
    menuCategories: 'Menu Categories',
    menuLead: 'Explore our curated Istanbul dining categories. Select any category to view its full plate list.',
    all: 'ALL',
    outOfStock: 'Out of stock',
    popular: 'Popular',
    from: 'From',
    chooseSize: 'Choose size',
    chooseSizeAndIngredients: 'Choose size and ingredients',
    orders: 'Orders',
    noOrdersYet: 'No orders yet',
    browseMenu: 'Browse menu',
    yourOrders: 'Your orders',
    otherPhones: 'Other phones',
    yourPhone: 'Your phone',
    anotherPhone: 'Another phone',
    bill: 'Bill',
    total: 'Total',
    paid: 'Paid',
    remaining: 'Remaining',
    splitCalculator: 'Equal split',
    perPerson: 'per person',
    tipOptional: 'Tip / Gratuity (optional)',
    courseLabel: 'Course timing',
    courseImmediate: 'Serve now',
    courseStarter: 'Starter (Course 1)',
    courseMainHold: 'Main (Hold · Fire later)',
    courseDessertHold: 'Dessert (Hold · Fire later)',
    kitchenNote: 'Kitchen note & allergies',
    callWaiter: 'Call Waiter',
    water: 'Water',
    cutlery: 'Cutlery & Napkins',
    assistance: 'Waiter Assistance',
    placeOrder: 'Place order',
    heldBadge: 'HELD FOR LATER',
    voided: 'VOIDED',
    comped: 'COMPED'
  },
  tr: {
    tabHome: 'Ana Sayfa',
    tabMenu: 'Menü',
    tabCraft: 'Oluştur',
    tabOrders: 'Siparişler',
    menuCategories: 'Menü Kategorileri',
    menuLead: 'İstanbul fine-dining mutfağımızdan özel kategorileri keşfedin. Tüm tabakları görmek için bir kategori seçin.',
    all: 'TÜMÜ',
    outOfStock: 'Tükendi',
    popular: 'Popüler',
    from: 'Başlangıç',
    chooseSize: 'Boyut seçin',
    chooseSizeAndIngredients: 'Boyut ve malzeme seçin',
    orders: 'Siparişler',
    noOrdersYet: 'Henüz sipariş yok',
    browseMenu: 'Menüyü incele',
    yourOrders: 'Siparişleriniz',
    otherPhones: 'Diğer cihazlar',
    yourPhone: 'Cihazınız',
    anotherPhone: 'Diğer cihaz',
    bill: 'Hesap',
    total: 'Toplam',
    paid: 'Ödenen',
    remaining: 'Kalan',
    splitCalculator: 'Eşit böl',
    perPerson: 'kişi başı',
    tipOptional: 'Bahşiş (isteğe bağlı)',
    courseLabel: 'Servis sırası',
    courseImmediate: 'Hemen servis et',
    courseStarter: 'Başlangıç (1. Servis)',
    courseMainHold: 'Ana Yemek (Beklet · Sonra pişir)',
    courseDessertHold: 'Tatlı (Beklet · Sonra pişir)',
    kitchenNote: 'Mutfak notu & alerji',
    callWaiter: 'Garson Çağır',
    water: 'Su',
    cutlery: 'Çatal & Peçete',
    assistance: 'Garson Yardımı',
    placeOrder: 'Siparişi gönder',
    heldBadge: 'SONRA SERVİS EDİLECEK',
    voided: 'İPTAL',
    comped: 'İKRAM'
  }
} as const;

export function t(lang: Lang, key: keyof typeof DICT.en): string {
  return DICT[lang]?.[key] ?? DICT.en[key];
}

export function localizeVariantName(v: Pick<MenuVariant, 'name' | 'name_tr'>, lang: Lang): string {
  if (lang === 'tr') {
    if (v.name_tr && v.name_tr.trim()) return v.name_tr;
    return translateDishNameTr(v.name);
  }
  return v.name;
}

const LEAKED_EN_DESC_RE = /\b(tomato|tomatoes|sweet basil|fresh buffalo|stone-baked|sourdough crust|and sweet)\b/i;

export function localizeVariantDesc(v: Pick<MenuVariant, 'description' | 'description_tr'>, lang: Lang): string {
  if (lang === 'tr') {
    if (v.description_tr && v.description_tr.trim() && !LEAKED_EN_DESC_RE.test(v.description_tr)) {
      return v.description_tr;
    }
    return translateDishDescTr(v.description);
  }
  return v.description;
}

const SKIP_TAGS = new Set(['CODE', 'PRE', 'SCRIPT', 'STYLE', 'TEXTAREA']);
const origPlaceholderMap = new WeakMap<HTMLElement, string>();
const writtenPlaceholderMap = new WeakMap<HTMLElement, string>();
const origTitleMap = new WeakMap<HTMLElement, string>();
const writtenTitleMap = new WeakMap<HTMLElement, string>();

export function LanguageBridge() {
  const [lang] = useLang();

  useEffect(() => {
    document.documentElement.lang = lang;
    const root = document.getElementById('root');
    if (!root) return;

    if (lang === 'en') {
      const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let node = walker.nextNode();
      while (node) {
        restoreEnTextNode(node as Text);
        node = walker.nextNode();
      }
      root.querySelectorAll<HTMLElement>('[placeholder],[title]').forEach(el => {
        const op = origPlaceholderMap.get(el);
        const wp = writtenPlaceholderMap.get(el);
        if (op !== undefined && wp !== undefined && el.getAttribute('placeholder') === wp) {
          el.setAttribute('placeholder', op);
        }
        origPlaceholderMap.delete(el);
        writtenPlaceholderMap.delete(el);

        const ot = origTitleMap.get(el);
        const wt = writtenTitleMap.get(el);
        if (ot !== undefined && wt !== undefined && el.getAttribute('title') === wt) {
          el.setAttribute('title', ot);
        }
        origTitleMap.delete(el);
        writtenTitleMap.delete(el);
      });
      return;
    }

    let cancelled = false;
    let observer: MutationObserver | null = null;
    let rafId = 0;
    let lateTimer = 0;

    void import('./trDictionary').then(({ translateTextToTr }) => {
      if (cancelled) return;

      const applyTrToSubtree = (container: Node) => {
        const walker = document.createTreeWalker(container, NodeFilter.SHOW_TEXT);
        let node = walker.nextNode();
        while (node) {
          const textNode = node as Text;
          const parentTag = textNode.parentElement?.tagName;
          if (!parentTag || !SKIP_TAGS.has(parentTag)) {
            applyTrToTextNode(textNode, translateTextToTr);
          }
          node = walker.nextNode();
        }
        if (container instanceof HTMLElement) {
          container.querySelectorAll<HTMLElement>('[placeholder],[title]').forEach(el => {
            const ph = el.getAttribute('placeholder');
            if (ph) {
              const lastPh = writtenPlaceholderMap.get(el);
              if (ph !== lastPh) {
                const trPh = translateTextToTr(ph);
                if (trPh !== ph) {
                  origPlaceholderMap.set(el, ph);
                  writtenPlaceholderMap.set(el, trPh);
                  el.setAttribute('placeholder', trPh);
                } else {
                  origPlaceholderMap.delete(el);
                  writtenPlaceholderMap.delete(el);
                }
              }
            }
            const ttl = el.getAttribute('title');
            if (ttl) {
              const lastTtl = writtenTitleMap.get(el);
              if (ttl !== lastTtl) {
                const trTtl = translateTextToTr(ttl);
                if (trTtl !== ttl) {
                  origTitleMap.set(el, ttl);
                  writtenTitleMap.set(el, trTtl);
                  el.setAttribute('title', trTtl);
                } else {
                  origTitleMap.delete(el);
                  writtenTitleMap.delete(el);
                }
              }
            }
          });
        }
      };

      applyTrToSubtree(root);
      lateTimer = window.setTimeout(() => {
        if (!cancelled) applyTrToSubtree(root);
      }, 120);

      observer = new MutationObserver(() => {
        if (rafId) return;
        rafId = window.requestAnimationFrame(() => {
          rafId = 0;
          if (!cancelled) applyTrToSubtree(root);
        });
      });
      observer.observe(root, { childList: true, subtree: true, characterData: true });
    });

    return () => {
      cancelled = true;
      if (rafId) window.cancelAnimationFrame(rafId);
      if (lateTimer) window.clearTimeout(lateTimer);
      observer?.disconnect();
    };
  }, [lang]);

  return null;
}
