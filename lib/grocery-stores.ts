import { guessCategory, itemKeyFor, parseListText, quantityLabel } from './list-import.ts';
import type { PantryCategory } from './food-history.ts';

/**
 * Where a household shops. `prefs.store` stays the first ("usual") store, which
 * older data and estimates rely on; `prefs.stores` lists every store they use.
 */
export const STORE_CHOICES = ['Trader Joe’s', 'Whole Foods Market', 'Safeway', 'Target', 'Walmart', 'Kroger', 'Aldi', 'Costco', 'Local market', 'Other'];

const MAX_STORES = 12;
const MAX_STORE_NAME = 40;

export interface StorePrefs {
  store: string;
  stores?: string[];
}

/** A store name typed by hand, tidied; empty when there's nothing usable. */
export function cleanStoreName(value: string): string {
  return value.replace(/\s+/g, ' ').trim().slice(0, MAX_STORE_NAME);
}

/** Every store the household uses, usual store first, without duplicates. */
export function householdStores(prefs: StorePrefs): string[] {
  const seen = new Set<string>();
  const stores: string[] = [];
  for (const name of [prefs.store, ...(prefs.stores ?? [])]) {
    const clean = typeof name === 'string' ? cleanStoreName(name) : '';
    const key = clean.toLocaleLowerCase();
    if (!clean || seen.has(key)) continue;
    seen.add(key);
    stores.push(clean);
  }
  return stores.slice(0, MAX_STORES);
}

/** Prefs for a chosen set of stores: the first becomes the usual store. */
export function prefsForStores<P extends StorePrefs>(prefs: P, stores: string[]): P {
  const list = householdStores({ store: stores[0] ?? prefs.store, stores });
  return { ...prefs, store: list[0] ?? prefs.store, stores: list };
}

/** The store an item is bought at; "usual" (or nothing) means the household's first store. */
export function storeOf(item: { store?: string }, prefs: StorePrefs): string {
  return item.store && item.store !== 'usual' ? item.store : prefs.store;
}

export function sameStore(a: string, b: string): boolean {
  return a.toLocaleLowerCase() === b.toLocaleLowerCase();
}

export interface StoreGrocery {
  id: string;
  name: string;
  category: string;
  priceEstimate: number;
  selected: boolean;
  checked: boolean;
  store?: string;
  purchasedAt?: string;
}

/** Rough first guess for a typed grocery with no receipt price yet; the shopper can edit it. */
export const PRICE_GUESS: Record<string, number> = { Produce: 2.5, Dairy: 3.5, Protein: 7, Bakery: 4, Pantry: 3.5, Household: 5, Other: 3.5 };

/**
 * Adds typed items ("milk, 2 lb chicken" or one per line) to a store's shopping list.
 * Something the household already has on file is put back on the list (and moved to
 * this store) instead of being duplicated; anything new is created at this store.
 */
export function addToStoreList<G extends StoreGrocery>(
  groceries: G[],
  text: string,
  store: string,
  makeItem: (fields: { name: string; category: PantryCategory; store: string }) => G,
): { groceries: G[]; added: string[] } {
  const rows = parseListText(text);
  if (!rows.length) return { groceries, added: [] };
  const byKey = new Map<string, G>();
  for (const item of groceries) {
    const key = itemKeyFor(item.name);
    if (key && !byKey.has(key)) byKey.set(key, item);
  }
  const reselect = new Map<string, G>();
  const created: G[] = [];
  const added: string[] = [];
  for (const row of rows) {
    const quantity = quantityLabel(row);
    const name = quantity ? `${row.name} (${quantity})` : row.name;
    const existing = byKey.get(row.key);
    if (existing) {
      reselect.set(existing.id, { ...existing, name: quantity ? name : existing.name, store, selected: true, checked: false, purchasedAt: undefined });
      added.push(existing.name);
      continue;
    }
    const item = makeItem({ name, category: row.category ?? guessCategory(row.name), store });
    byKey.set(row.key, item);
    created.push(item);
    added.push(name);
  }
  return {
    groceries: [...groceries.map((item) => reselect.get(item.id) ?? item), ...created],
    added,
  };
}

/** Groups items by the store they're bought at, in the household's store order. */
export function groupByStore<G extends StoreGrocery>(items: G[], prefs: StorePrefs): Array<{ store: string; items: G[] }> {
  const order = householdStores(prefs);
  const groups = new Map<string, { store: string; items: G[] }>();
  for (const name of order) groups.set(name.toLocaleLowerCase(), { store: name, items: [] });
  for (const item of items) {
    const store = storeOf(item, prefs);
    const key = store.toLocaleLowerCase();
    if (!groups.has(key)) groups.set(key, { store, items: [] });
    groups.get(key)!.items.push(item);
  }
  return [...groups.values()];
}
