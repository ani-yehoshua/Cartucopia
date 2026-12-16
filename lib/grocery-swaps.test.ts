import assert from 'node:assert/strict';
import test from 'node:test';
import { acceptDecision, isLoggableSwap, swapToCheaper, type SwappableGrocery } from './grocery-swaps.ts';

const salmon: SwappableGrocery & { selected: boolean } = { name: 'Salmon fillet', priceEstimate: 12, cheaperAlternative: 'Canned salmon', cheaperPrice: 5, selected: false };

test('a swap accepted in swipe mode keeps what it replaced, so checkout logs it', () => {
  const swapped = swapToCheaper(salmon);
  const stored = acceptDecision(salmon, swapped);
  assert.equal(stored.name, 'Canned salmon');
  assert.equal(stored.selected, true);
  assert.equal(stored.originalName, 'Salmon fillet');
  assert.equal(stored.originalPriceEstimate, 12);
  assert.equal(isLoggableSwap(stored), true);
});

test('saying yes without a swap logs nothing', () => {
  const stored = acceptDecision(salmon, salmon);
  assert.equal(stored.name, 'Salmon fillet');
  assert.equal(isLoggableSwap(stored), false);
});

test('swapping back to the original clears the markers so no savings are claimed', () => {
  const there = swapToCheaper(salmon);
  const back = swapToCheaper(there);
  assert.equal(back.name, 'Salmon fillet');
  assert.equal(back.originalName, undefined);
  assert.equal(back.originalPriceEstimate, undefined);
  assert.equal(isLoggableSwap(back), false);
});
