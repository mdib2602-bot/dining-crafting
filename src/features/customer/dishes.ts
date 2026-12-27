import type { Category, CategoryConfig, MenuVariant } from '../../shared/types';

export type CategoryMeta = { slug: string; category: Category; label: string; blurb: string };

export const CATEGORY_META: CategoryMeta[] = [
  { slug: 'pizza', category: 'Pizza', label: 'Pizza', blurb: 'Wood-fired sourdough pizzas' },
  { slug: 'sandwiches', category: 'Sandwiches', label: 'Sandwiches', blurb: 'Artisan toasted sandwiches' },
  { slug: 'burgers', category: 'Burgers', label: 'Burgers', blurb: 'Dry-aged gourmet burgers' },
  { slug: 'grills-plates', category: 'Grills & Plates', label: 'Grills & Plates', blurb: 'Charcoal grills & Anatolian mains' },
  { slug: 'pasta-risotto', category: 'Pasta & Risotto', label: 'Pasta & Risotto', blurb: 'Handmade pasta & truffle risotto' },
  { slug: 'appetizers', category: 'Appetizers', label: 'Appetizers', blurb: 'Aegean mezze & cold starters' },
  { slug: 'salads', category: 'Salads', label: 'Salads', blurb: 'Seasonal Aegean & chef salads' },
  { slug: 'sides', category: 'Sides', label: 'Sides', blurb: 'Signature accompaniments' },
  { slug: 'patisserie', category: 'Patisserie', label: 'Patisserie', blurb: 'Istanbul sweets & fine desserts' },
  { slug: 'drinks', category: 'Drinks', label: 'Drinks', blurb: 'Soft drinks & artisan mocktails' }
];

export function buildCategoryMeta(categories?: CategoryConfig[], dishes?: Dish[]): CategoryMeta[] {
  const base: CategoryMeta[] =
    categories && categories.length > 0
      ? categories.map(c => ({
          slug: c.slug,
          category: c.key,
          label: c.label,
          blurb: c.blurb || ''
        }))
      : CATEGORY_META;
  if (!dishes?.length) return base;
  const known = new Set(base.map(c => c.category.toLowerCase()));
  const extra: CategoryMeta[] = [];
  for (const d of dishes) {
    const key = d.category.trim();
    if (key && !known.has(key.toLowerCase())) {
      known.add(key.toLowerCase());
      extra.push({
        slug: key.toLowerCase().replace(/[^a-z0-9]+/g, '-').replace(/^-+|-+$/g, '') || key.toLowerCase(),
        category: key,
        label: key,
        blurb: ''
      });
    }
  }
  return extra.length > 0 ? [...base, ...extra] : base;
}

export function categoryFromSlug(slug?: string, meta: CategoryMeta[] = CATEGORY_META): CategoryMeta | undefined {
  if (!slug) return undefined;
  const wanted = slug.toLowerCase();
  return meta.find(c => c.slug.toLowerCase() === wanted || c.category.toLowerCase() === wanted);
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
