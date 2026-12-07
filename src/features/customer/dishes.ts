import type { Category, MenuVariant } from '../../shared/types';

export type CategoryMeta = { slug: string; category: Category; label: string; blurb: string };

export const CATEGORY_META: CategoryMeta[] = [
  { slug: 'pizza', category: 'Pizza', label: 'Pizza', blurb: 'Wood-fired sourdough' },
  { slug: 'sandwiches', category: 'Sandwiches', label: 'Sandwiches', blurb: 'Grilled and toasted' },
  { slug: 'appetizers', category: 'Appetizers', label: 'Appetizers', blurb: 'Shareable starters' },
  { slug: 'sides', category: 'Sides', label: 'Sides', blurb: 'Crisp and fresh' },
  { slug: 'drinks', category: 'Drinks', label: 'Drinks', blurb: 'Chilled and crafted' }
];

export function categoryFromSlug(slug?: string): CategoryMeta | undefined {
  if (!slug) return undefined;
  const wanted = slug.toLowerCase();
  return CATEGORY_META.find(c => c.slug === wanted);
}

export type Dish = {
  itemKey: string;
  category: Category;
  name: string;
  description: string;
  variants: MenuVariant[];
};

export function groupDishes(menu: MenuVariant[]): Dish[] {
  const map = new Map<string, Dish>();
  for (const variant of menu) {
    const existing = map.get(variant.item_key);
    if (existing) {
      existing.variants.push(variant);
    } else {
      map.set(variant.item_key, {
        itemKey: variant.item_key,
        category: variant.category,
        name: variant.name,
        description: variant.description,
        variants: [variant]
      });
    }
  }
  return [...map.values()];
}

export const POPULAR_KEYS = new Set([
  'margherita-pizza',
  'chicken-sandwich',
  'crispy-fries',
  'mint-lemonade',
  'halloumi-bites'
]);

export function dishInStock(dish: Dish): boolean {
  return dish.variants.some(v => v.stock > 0);
}
