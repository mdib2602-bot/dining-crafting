import { useEffect, useState } from 'react';
import type { DietaryTag, MenuVariant } from './types';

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
    menuLead: 'Explore our 10 curated Istanbul dining collections. Select any category to view its full plate list.',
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
    menuLead: 'İstanbul fine-dining mutfağımızdan 10 özel koleksiyonu keşfedin. Tüm tabakları görmek için bir kategori seçin.',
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
  if (lang === 'tr' && v.name_tr && v.name_tr.trim()) return v.name_tr;
  return v.name;
}

export function localizeVariantDesc(v: Pick<MenuVariant, 'description' | 'description_tr'>, lang: Lang): string {
  if (lang === 'tr' && v.description_tr && v.description_tr.trim()) return v.description_tr;
  return v.description;
}
