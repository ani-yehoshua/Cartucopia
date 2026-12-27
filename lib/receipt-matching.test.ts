import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateSavingsBreakdown } from './food-history.ts';
import type { FreshnessItem, PurchaseEvent } from './food-history.ts';
import { calculateHouseholdLevelProgress } from './level-system.ts';
import {
  applyReceipt, itemKey, likelyTripFor, nameSimilarity, receiptPriceFor, recordPrice, suggestMatches, typicalPrice,
} from './receipt-matching.ts';
import type { ReceiptLine } from './receipt-matching.ts';

let counter = 0;
const helpers = {
  describe: (name: string) => ({ category: (/soap|towel|foil/i.test(name) ? 'Household' : 'Produce') as 'Household' | 'Produce', iconKey: 'leaf' }),
  newId: () => `id-${++counter}`,
};
const isFood = (name: string) => helpers.describe(name).category !== 'Household';
const shelf = (id: string, name: string, extra: Partial<FreshnessItem & { isDemo?: boolean }> = {}) =>
  ({ id, name, category: 'Produce' as const, quantity: '1', iconKey: 'leaf', ...extra });
const estimatedTrip: PurchaseEvent = {
  id: 'trip-1', purchasedAt: '2026-12-14', estimatedTotal: 30, weeklyBudget: 80, source: 'weekly-list',
  items: [
    { id: 'ti-spinach', name: 'Baby spinach', category: 'Produce', quantity: '1', store: 'Trader Joe’s', estimatedPrice: 3.5, iconKey: 'leaf' },
    { id: 'ti-eggs', name: 'Free-range eggs', category: 'Dairy', quantity: '1', store: 'Trader Joe’s', estimatedPrice: 5, iconKey: 'egg' },
  ],
};

test('receipt abbreviations still match the right grocery', () => {
  assert.ok(nameSimilarity('ORG BABY SPINACH', 'Baby spinach') >= 0.9);
  assert.ok(nameSimilarity('BNNAS', 'Bananas') >= 0.9);
  assert.ok(nameSimilarity('Cherry tomatoes', 'Free-range eggs') < 0.3);
  assert.equal(itemKey('Organic Bananas'), itemKey('banana'));
});

test('suggestions prefer the trip being replaced, never reuse a target, and leave household goods price-only', () => {
  const lines = suggestMatches([
    { id: 'l1', name: 'ORG BABY SPINACH', quantity: 1, unitPrice: 2.99, lineTotal: 2.99 },
    { id: 'l2', name: 'Baby spinach', quantity: 1, unitPrice: 2.99, lineTotal: 2.99 },
    { id: 'l3', name: 'Lemons', quantity: 3, unitPrice: 0.5, lineTotal: 1.5 },
    { id: 'l4', name: 'Dish soap', quantity: 1, unitPrice: 3.49, lineTotal: 3.49 },
    { id: 'l5', name: 'Mangoes', quantity: 1, unitPrice: 1.2, lineTotal: 1.2 },
  ], [shelf('p-spinach', 'Baby spinach'), shelf('p-lemon', 'Lemons'), shelf('demo-mango', 'Mango', { isDemo: true })], estimatedTrip.items, isFood);
  assert.deepEqual(lines[0].match, { kind: 'trip-item', id: 'ti-spinach' });
  assert.deepEqual(lines[1].match, { kind: 'pantry', id: 'p-spinach' });
  assert.deepEqual(lines[2].match, { kind: 'pantry', id: 'p-lemon' });
  assert.deepEqual(lines[3].match, { kind: 'price-only' });
  assert.deepEqual(lines[4].match, { kind: 'new' }, 'demo pantry items are never matched');
});

test('the receipt finds the nearby estimated trip, ignoring demo and already-paid trips', () => {
  const paid = { ...estimatedTrip, id: 'paid', actualTotal: 20 };
  const demo = { ...estimatedTrip, id: 'demo', isDemo: true, purchasedAt: '2026-12-15' };
  const old = { ...estimatedTrip, id: 'old', purchasedAt: '2026-12-01' };
  assert.equal(likelyTripFor([paid, demo, old, estimatedTrip], '2026-12-15')?.id, 'trip-1');
  assert.equal(likelyTripFor([old], '2026-12-15'), undefined);
});

test('price history keeps one entry per item with the newest price first', () => {
  let history = recordPrice([], 'Baby spinach', 3.49, '2026-12-01', 'Safeway');
  history = recordPrice(history, 'BABY SPINACH', 2.99, '2026-12-14', 'Trader Joe’s');
  history = recordPrice(history, 'Baby spinach', 2.99, '2026-12-14', 'Trader Joe’s');
  assert.equal(history.length, 1);
  assert.equal(history[0].lastPrice, 2.99);
  assert.deepEqual(history[0].prices.map(p => p.price), [2.99, 3.49]);
  assert.equal(receiptPriceFor(history, 'baby spinach')?.lastPrice, 2.99);
  assert.equal(receiptPriceFor(history, 'Kale'), undefined);
  assert.equal(typicalPrice({ quantity: 3, unitPrice: 0.5, lineTotal: 1.5 }), 0.5);
  assert.equal(typicalPrice({ quantity: 2.1, unitPrice: 0.29, lineTotal: 0.61 }), 0.61);
});

test('updating an estimated trip replaces its total instead of counting the trip twice', () => {
  const pantry = [shelf('p-spinach', 'Baby spinach', { addedAt: '2026-12-14', estimatedCost: 3.5 }), shelf('p-old', 'Lemons')];
  const lines: ReceiptLine[] = [
    { id: 'l1', name: 'ORG BABY SPINACH', quantity: 1, unitPrice: 2.99, lineTotal: 2.99, match: { kind: 'trip-item', id: 'ti-spinach' } },
    { id: 'l2', name: 'Pears', quantity: 1, unitPrice: 2, lineTotal: 2, match: { kind: 'new' } },
    { id: 'l3', name: 'Foil', quantity: 1, unitPrice: 4, lineTotal: 4, match: { kind: 'price-only' } },
  ];
  const { state, summary } = applyReceipt({ pantry, purchases: [estimatedTrip], priceHistory: [] }, {
    store: 'Trader Joe’s', purchaseDate: '2026-12-14', total: 27.4, lines, replacePurchaseId: 'trip-1', weeklyBudget: 80,
  }, helpers);
  assert.equal(state.purchases.length, 1);
  assert.equal(state.purchases[0].actualTotal, 27.4);
  assert.equal(state.purchases[0].estimatedTotal, 30, 'the original estimate stays for reference');
  assert.equal(state.purchases[0].items.find(i => i.id === 'ti-spinach')?.actualPrice, 2.99);
  assert.equal(state.pantry.find(p => p.id === 'p-spinach')?.paidPrice, 2.99, 'shelf copy from that trip gets the real price');
  assert.equal(state.pantry.find(p => p.id === 'p-old')?.paidPrice, undefined);
  const pears = state.pantry.find(p => p.name === 'Pears');
  assert.equal(pears?.paidPrice, 2);
  assert.ok(pears?.freshUntil, 'new food gets a freshness estimate');
  assert.ok(!state.pantry.some(p => p.name === 'Foil'), 'price-only lines stay off the shelf');
  assert.equal(state.priceHistory.length, 3);
  assert.equal(summary.updatedTrip, true);

  // Savings and levels read the paid total, and the trip is counted once.
  const savings = calculateSavingsBreakdown({ purchases: state.purchases, foodUses: [], cheaperSwaps: [] }, 'week', '2026-12-15');
  assert.equal(savings.underBudgetSaved, round(80 - 27.4));
  assert.equal(savings.purchaseCount, 1);
  const levels = calculateHouseholdLevelProgress({ purchases: state.purchases, foodUses: [], overbuyAvoided: [] });
  const doubled = calculateHouseholdLevelProgress({ purchases: [...state.purchases, { ...state.purchases[0], id: 'dupe' }], foodUses: [], overbuyAvoided: [] });
  assert.ok(levels.pointsFromMoneySaved >= doubled.pointsFromMoneySaved, 'a second copy of the trip would only eat into savings');
});

test('a receipt with no matching trip becomes one new trip using line totals when no total was read', () => {
  const { state, summary } = applyReceipt({ pantry: [], purchases: [], priceHistory: [] }, {
    store: 'Safeway', purchaseDate: '2026-12-10', total: null, weeklyBudget: 60,
    lines: [
      { id: 'a', name: 'Bread', quantity: 1, unitPrice: 3.25, lineTotal: 3.25, match: { kind: 'new' } },
      { id: 'b', name: '  ', quantity: 1, unitPrice: 1, lineTotal: 1, match: { kind: 'new' } },
    ],
  }, helpers);
  assert.equal(state.purchases.length, 1);
  assert.equal(state.purchases[0].actualTotal, 3.25);
  assert.equal(state.purchases[0].source, 'receipt');
  assert.equal(summary.addedToPantry, 1);
});

const round = (value: number) => Math.round(value * 100) / 100;

test('a line the scan marked as not food goes on the Household shelf without a freshness date', () => {
  const [line] = suggestMatches([
    { id: 'l1', name: 'e.l.f. Lip Oil', quantity: 1, unitPrice: 8, lineTotal: 8, isFood: false },
  ], [], [], isFood);
  assert.deepEqual(line.match, { kind: 'new' });
  const { state } = applyReceipt(
    { pantry: [] as ReturnType<typeof shelf>[], purchases: [], priceHistory: [] },
    { store: 'Target', purchaseDate: '2026-12-21', total: 8, lines: [line], weeklyBudget: 80 },
    helpers,
  );
  const added = state.pantry.find(item => item.name === 'e.l.f. Lip Oil');
  assert.equal(added?.category, 'Household');
  assert.equal(added?.freshUntil ?? null, null);
});

test('pantry rows a receipt adds remember their trip, so removing the trip can take them too', () => {
  const [line] = suggestMatches([
    { id: 'l1', name: 'Lemons', quantity: 3, unitPrice: 0.5, lineTotal: 1.5 },
  ], [], [], isFood);
  const { state } = applyReceipt(
    { pantry: [] as ReturnType<typeof shelf>[], purchases: [], priceHistory: [] },
    { store: 'Aldi', purchaseDate: '2026-12-21', total: 1.5, lines: [line], weeklyBudget: 80 },
    helpers,
  );
  const trip = state.purchases.at(-1)!;
  assert.equal((state.pantry[0] as { fromPurchaseId?: string }).fromPurchaseId, trip.id);
});
