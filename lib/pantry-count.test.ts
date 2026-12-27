import assert from 'node:assert/strict';
import test from 'node:test';
import { pantryCount, takeSome } from './pantry-count.ts';

test('only plain counts of two or more ask how many', () => {
  assert.deepEqual(pantryCount('3'), { count: 3, rest: '' });
  assert.deepEqual(pantryCount('6 eggs'), { count: 6, rest: ' eggs' });
  assert.equal(pantryCount('1'), null);
  assert.equal(pantryCount('2 lb'), null);
  assert.equal(pantryCount('1 handful'), null);
  assert.equal(pantryCount('half a bag'), null);
});

test('using some of a counted item keeps the rest, with its share of the price', () => {
  const item = { id: 'p', name: 'Avocados', category: 'Produce' as const, quantity: '3', iconKey: 'leaf', estimatedCost: 3, paidPrice: 3 };
  const { taken, left } = takeSome(item, 1);
  assert.equal(taken.quantity, '1');
  assert.equal(taken.estimatedCost, 1);
  assert.equal(left?.quantity, '2');
  assert.equal(left?.paidPrice, 2);
  assert.equal(takeSome(item, 3).left, null);
});
