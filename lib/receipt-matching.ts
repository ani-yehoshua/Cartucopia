import { initialFreshness } from './food-history.ts';
import type { FreshnessItem, PantryCategory, PurchaseEvent, PurchasedItem } from './food-history';

/** One line on the review sheet, after the person has had a chance to fix it. */
export interface ReceiptLine {
  id: string;
  name: string;
  quantity: number;
  unitPrice: number | null;
  lineTotal: number;
  match: LineMatch;
  /** As printed on the receipt, and the item number on that line, for remembering names. */
  receiptText?: string;
  itemNumber?: string;
  /** The name the scan or an earlier fix suggested, so a rename can be remembered. */
  suggestedName?: string;
  /** False for things that aren't food (soap, makeup, paper towels): they go on the Household shelf. */
  isFood?: boolean;
}

/**
 * Where a receipt line lands when saved:
 * - `pantry`: an item already on the shelf gets the real price
 * - `trip-item`: a line from the estimated trip being updated gets the real price
 * - `new`: food that isn't tracked yet joins the pantry with a freshness estimate
 * - `price-only`: just remember the price (bags, soap, things you don't track)
 */
export type LineMatch =
  | { kind: 'pantry'; id: string }
  | { kind: 'trip-item'; id: string }
  | { kind: 'new' }
  | { kind: 'price-only' };

export interface PricePoint { price: number; paidAt: string; store?: string }

/** One entry per item name, shared by the household, newest price first. */
export interface PriceHistoryEntry {
  key: string;
  name: string;
  lastPrice: number;
  lastPaidAt: string;
  store?: string;
  prices: PricePoint[];
}

export interface ReceiptReview {
  store: string;
  purchaseDate: string;
  total: number | null;
  lines: ReceiptLine[];
  /** Estimated trip this receipt replaces, so it is never counted twice. */
  replacePurchaseId?: string;
  receiptUploadId?: string;
  weeklyBudget: number;
}

export interface ReceiptState<P extends FreshnessItem & { isDemo?: boolean }> {
  pantry: P[];
  purchases: PurchaseEvent[];
  priceHistory: PriceHistoryEntry[];
}

export interface ReceiptHelpers {
  describe: (name: string) => { category: PantryCategory; iconKey: string };
  newId: () => string;
}

export interface ReceiptSummary {
  realPrices: number;
  addedToPantry: number;
  total: number;
  updatedTrip: boolean;
}

const MAX_PRICE_POINTS = 6;
const filler = new Set(['the', 'a', 'of', 'and', 'with', 'fresh', 'pack', 'pk', 'ea', 'each', 'lb', 'lbs', 'oz', 'ct', 'g', 'kg']);
const expansions: Record<string, string> = { org: 'organic', bnna: 'banana', bnnas: 'banana', chkn: 'chicken', grnd: 'ground', whl: 'whole', mlk: 'milk', bf: 'beef', tom: 'tomato', tomatoes: 'tomato', potatoes: 'potato', berries: 'berry', leaves: 'leaf' };

const round = (value: number) => Math.round(value * 100) / 100;

function singular(word: string): string {
  if (expansions[word]) return expansions[word];
  if (word.length > 4 && word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (word.length > 3 && word.endsWith('s') && !word.endsWith('ss')) return word.slice(0, -1);
  return word;
}

function tokens(name: string): string[] {
  return name
    .toLocaleLowerCase()
    .normalize('NFKD')
    .replace(/[\u0300-\u036f]/g, '')
    .replace(/[^a-z0-9 ]+/g, ' ')
    .split(/\s+/)
    .filter(word => word && !/^\d+$/.test(word) && !filler.has(word))
    .map(singular)
    .filter(word => word !== 'organic');
}

/** A stable key for "the same thing" across receipts, pantry, and the grocery list. */
export function itemKey(name: string): string {
  return tokens(name).sort().join(' ');
}

/** 0–1: how likely two names are the same grocery. */
export function nameSimilarity(a: string, b: string): number {
  const left = new Set(tokens(a));
  const right = new Set(tokens(b));
  if (!left.size || !right.size) return 0;
  let shared = 0;
  for (const word of left) {
    if (right.has(word)) { shared += 1; continue; }
    // Receipt abbreviations: "spin" ~ "spinach", "chees" ~ "cheese".
    if (word.length >= 4 && [...right].some(other => other.length >= 4 && (other.startsWith(word) || word.startsWith(other)))) shared += 0.8;
  }
  const smaller = Math.min(left.size, right.size);
  const larger = Math.max(left.size, right.size);
  // All of the shorter name is present → strong match ("Spinach" vs "Baby spinach").
  return Math.min(1, (shared / smaller) * 0.75 + (shared / larger) * 0.25);
}

const MATCH_THRESHOLD = 0.6;

/** The estimated trip a receipt most likely belongs to: the newest real one within three days, without a paid total. */
export function likelyTripFor(purchases: PurchaseEvent[], receiptDate: string): PurchaseEvent | undefined {
  const day = (key: string) => new Date(`${key}T12:00:00Z`).getTime() / 86_400_000;
  return purchases
    .filter(event => !event.isDemo && event.actualTotal === undefined && Math.abs(day(event.purchasedAt) - day(receiptDate)) <= 3)
    .sort((a, b) => Math.abs(day(a.purchasedAt) - day(receiptDate)) - Math.abs(day(b.purchasedAt) - day(receiptDate)) || b.purchasedAt.localeCompare(a.purchasedAt))[0];
}

/**
 * Suggests a match for every line. Trip items win over pantry items (that's the
 * estimate being replaced), each target is used at most once, and anything
 * below the threshold becomes a new pantry item. When the scan didn't say whether a
 * line is food, a name that doesn't look like food is only priced; a line the scan
 * marked as not food goes onto the Household shelf.
 */
export function suggestMatches(
  lines: Omit<ReceiptLine, 'match'>[],
  pantry: (FreshnessItem & { isDemo?: boolean })[],
  tripItems: PurchasedItem[],
  isFood: (name: string) => boolean,
): ReceiptLine[] {
  const candidates = [
    ...tripItems.map(item => ({ kind: 'trip-item' as const, id: item.id, name: item.name, bonus: 0.05 })),
    ...pantry.filter(item => !item.isDemo).map(item => ({ kind: 'pantry' as const, id: item.id, name: item.name, bonus: item.paidPrice === undefined ? 0.02 : 0 })),
  ];
  const pairs = lines.flatMap((line, lineIndex) => candidates.map(candidate => ({
    lineIndex, candidate, score: nameSimilarity(line.name, candidate.name) + candidate.bonus,
  }))).filter(pair => pair.score >= MATCH_THRESHOLD).sort((a, b) => b.score - a.score);
  const usedTargets = new Set<string>();
  const assigned = new Map<number, LineMatch>();
  for (const pair of pairs) {
    const targetKey = `${pair.candidate.kind}:${pair.candidate.id}`;
    if (assigned.has(pair.lineIndex) || usedTargets.has(targetKey)) continue;
    usedTargets.add(targetKey);
    assigned.set(pair.lineIndex, { kind: pair.candidate.kind, id: pair.candidate.id });
  }
  return lines.map((line, index) => ({
    ...line,
    match: assigned.get(index) ?? (line.isFood !== undefined || isFood(line.name) ? { kind: 'new' } : { kind: 'price-only' }),
  }));
}

/** What one "usual buy" of this line costs: per-unit for multi-packs, whole line for weighed goods. */
export function typicalPrice(line: Pick<ReceiptLine, 'quantity' | 'unitPrice' | 'lineTotal'>): number {
  if (Number.isInteger(line.quantity) && line.quantity > 1) return round(line.unitPrice ?? line.lineTotal / line.quantity);
  return round(line.lineTotal);
}

export function recordPrice(
  history: PriceHistoryEntry[],
  name: string,
  price: number,
  paidAt: string,
  store?: string,
): PriceHistoryEntry[] {
  const key = itemKey(name);
  if (!key || !Number.isFinite(price) || price < 0) return history;
  const existing = history.find(entry => entry.key === key);
  const point: PricePoint = { price: round(price), paidAt, ...(store ? { store } : {}) };
  const prices = [point, ...(existing?.prices ?? []).filter(old => !(old.paidAt === paidAt && old.price === point.price))]
    .sort((a, b) => b.paidAt.localeCompare(a.paidAt))
    .slice(0, MAX_PRICE_POINTS);
  const newest = prices[0];
  const entry: PriceHistoryEntry = {
    key,
    name: existing && existing.lastPaidAt > paidAt ? existing.name : name,
    lastPrice: newest.price,
    lastPaidAt: newest.paidAt,
    ...(newest.store ? { store: newest.store } : {}),
    prices,
  };
  return existing ? history.map(item => item.key === key ? entry : item) : [...history, entry];
}

/** The household's last paid price for a grocery, if a receipt has ever covered it. */
export function receiptPriceFor(history: PriceHistoryEntry[], name: string): PriceHistoryEntry | undefined {
  const key = itemKey(name);
  if (!key) return undefined;
  return history.find(entry => entry.key === key)
    ?? history
      .map(entry => ({ entry, score: nameSimilarity(entry.name, name) }))
      .filter(match => match.score >= 0.85)
      .sort((a, b) => b.score - a.score)[0]?.entry;
}

/**
 * Applies a reviewed receipt. An estimated trip it belongs to is updated in place
 * (its actual total replaces the estimate) instead of adding a second trip.
 */
export function applyReceipt<P extends FreshnessItem & { isDemo?: boolean }>(
  state: ReceiptState<P>,
  review: ReceiptReview,
  helpers: ReceiptHelpers,
): { state: ReceiptState<P>; summary: ReceiptSummary } {
  const lines = review.lines.filter(line => line.name.trim() && Number.isFinite(line.lineTotal) && line.lineTotal >= 0);
  const total = round(review.total ?? lines.reduce((sum, line) => sum + line.lineTotal, 0));
  const store = review.store.trim() || undefined;
  const trip = review.replacePurchaseId
    ? state.purchases.find(event => event.id === review.replacePurchaseId && !event.isDemo)
    : undefined;

  const tripPriceById = new Map<string, number>();
  const pantryPriceById = new Map<string, number>();
  const extraTripItems: PurchasedItem[] = [];
  const newPantry: P[] = [];
  let priceHistory = state.priceHistory;
  let realPrices = 0;
  // New pantry rows remember the trip they came from, so removing that trip can take them too.
  const tripId = trip ? trip.id : helpers.newId();

  for (const line of lines) {
    const name = line.name.trim();
    const guessed = helpers.describe(name);
    const described = line.isFood === false ? { ...guessed, category: 'Household' as PantryCategory } : guessed;
    const quantityLabel = Number.isInteger(line.quantity) ? String(line.quantity) : `${line.quantity}`;
    let historyName = name;
    if (line.match.kind === 'trip-item' && trip?.items.some(item => item.id === (line.match as { id: string }).id)) {
      tripPriceById.set(line.match.id, line.lineTotal);
      historyName = trip.items.find(item => item.id === (line.match as { id: string }).id)!.name;
      realPrices += 1;
    } else {
      extraTripItems.push({ id: helpers.newId(), name, category: described.category, quantity: quantityLabel, store: store ?? '', estimatedPrice: line.lineTotal, actualPrice: line.lineTotal, iconKey: described.iconKey });
      if (line.match.kind === 'pantry') {
        const target = state.pantry.find(item => item.id === (line.match as { id: string }).id);
        if (target) { pantryPriceById.set(target.id, line.lineTotal); historyName = target.name; realPrices += 1; }
      } else if (line.match.kind === 'new') {
        newPantry.push({
          id: helpers.newId(), name, category: described.category, quantity: quantityLabel, iconKey: described.iconKey,
          estimatedCost: line.lineTotal, paidPrice: line.lineTotal, fromPurchaseId: tripId,
          ...initialFreshness({ name, category: described.category }, review.purchaseDate),
        } as P);
        realPrices += 1;
      }
    }
    priceHistory = recordPrice(priceHistory, historyName, typicalPrice(line), review.purchaseDate, store);
  }

  // Pantry rows created by the trip being replaced pick up their real price too.
  if (trip) {
    for (const item of trip.items) {
      const paid = tripPriceById.get(item.id);
      if (paid === undefined) continue;
      const shelfCopy = state.pantry.find(p => !pantryPriceById.has(p.id) && p.paidPrice === undefined && p.addedAt === trip.purchasedAt && itemKey(p.name) === itemKey(item.name));
      if (shelfCopy) pantryPriceById.set(shelfCopy.id, paid);
    }
  }

  const pantry = [
    ...state.pantry.map(item => pantryPriceById.has(item.id)
      ? { ...item, paidPrice: pantryPriceById.get(item.id), estimatedCost: pantryPriceById.get(item.id) }
      : item),
    ...newPantry,
  ];

  const purchases = trip
    ? state.purchases.map(event => event.id !== trip.id ? event : {
        ...event,
        purchasedAt: review.purchaseDate,
        actualTotal: total,
        store: store ?? event.store,
        source: 'receipt' as const,
        items: [
          ...event.items.map(item => tripPriceById.has(item.id) ? { ...item, actualPrice: tripPriceById.get(item.id) } : item),
          ...extraTripItems,
        ],
        ...(review.receiptUploadId ? { receiptUploadId: review.receiptUploadId } : {}),
      })
    : [...state.purchases, {
        id: tripId,
        purchasedAt: review.purchaseDate,
        items: extraTripItems,
        estimatedTotal: total,
        actualTotal: total,
        weeklyBudget: review.weeklyBudget,
        store,
        source: 'receipt' as const,
        ...(review.receiptUploadId ? { receiptUploadId: review.receiptUploadId } : {}),
      }];

  return {
    state: { pantry, purchases, priceHistory },
    summary: { realPrices, addedToPantry: newPantry.length, total, updatedTrip: Boolean(trip) },
  };
}
