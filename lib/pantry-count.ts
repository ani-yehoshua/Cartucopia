import type { FreshnessItem } from './food-history.ts';

// Amounts measured rather than counted: "2 lb" of chicken isn't two of anything.
const MEASURES = /^(lbs?|pounds?|oz|ounces?|g|grams?|kg|ml|l|liters?|litres?|cups?|tbsp|tsp|gal|gallons?|pints?|quarts?|qt|fl)\b/i;

/** How many of a pantry item there are, when its quantity is a plain count of 2 or more ("3", "6 eggs", "2 cans"). */
export function pantryCount(quantity: string): { count: number; rest: string } | null {
  const match = /^\s*(\d+)(\s.*)?$/.exec(quantity ?? '');
  if (!match) return null;
  const count = Number(match[1]);
  const rest = match[2] ?? '';
  if (count < 2 || count > 99 || MEASURES.test(rest.trim())) return null;
  return { count, rest };
}

const share = (value: number | undefined, part: number, whole: number) =>
  value === undefined ? undefined : Math.round(value * (part / whole) * 100) / 100;

/**
 * Splits a counted pantry item when only some of it was used or tossed:
 * `taken` is what to record (its share of the price), `left` stays in the
 * pantry, or is null when all of it went.
 */
export function takeSome<P extends FreshnessItem>(item: P, howMany: number): { taken: P; left: P | null } {
  const parsed = pantryCount(item.quantity);
  if (!parsed || howMany >= parsed.count) return { taken: item, left: null };
  const n = Math.max(1, Math.floor(howMany));
  const remaining = parsed.count - n;
  return {
    taken: { ...item, quantity: `${n}${parsed.rest}`, estimatedCost: share(item.estimatedCost, n, parsed.count), paidPrice: share(item.paidPrice, n, parsed.count) },
    left: { ...item, quantity: `${remaining}${parsed.rest}`, estimatedCost: share(item.estimatedCost, remaining, parsed.count), paidPrice: share(item.paidPrice, remaining, parsed.count) },
  };
}
