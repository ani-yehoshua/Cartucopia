import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateGroceryNeed, ingredientsMatch, type PlanningMeal } from './grocery-planning.ts';

const meals: PlanningMeal[] = [
  { dayKey: '2026-12-15', dayLabel: 'Tuesday', name: 'soup', ingredients: ['1 onion', '2 cups carrots'] },
  { dayKey: '2026-12-17', dayLabel: 'Thursday', name: 'tacos', ingredients: ['1 onion', '2 tortillas'] },
];

test('planned recipe quantities combine across dinner days and subtract pantry stock', () => {
  const need = calculateGroceryNeed('Onions', meals, [{ name: 'Yellow onion', quantity: '1 onion' }]);
  assert.equal(need.plannedQuantity, 2);
  assert.equal(need.pantryQuantity, 1);
  assert.equal(need.buyQuantity, 1);
  assert.equal(need.buyQuantityLabel, '1 Onion');
  assert.equal(need.quantityLabel, 'Buy 1 Onion (you have 1 Onion; plan needs 2 Onions)');
  assert.equal(need.usageLabel, 'For Tuesday’s soup and Thursday’s tacos.');
});

test('fully covered items are flagged so the shopper can skip a duplicate', () => {
  const need = calculateGroceryNeed('Onions', meals, [{ name: 'Yellow onion', quantity: '2 onions' }]);
  assert.equal(need.alreadyInPantry, true);
  assert.equal(need.fullyCovered, true);
  assert.equal(need.buyQuantity, 0);
  assert.match(need.quantityLabel, /Already have enough/);
});

test('half-used pantry quantity is discounted when calculating what is still needed', () => {
  const need = calculateGroceryNeed('Carrots', [
    { dayKey: '2026-12-15', dayLabel: 'Tuesday', name: 'soup', ingredients: ['2 carrots'] },
  ], [
    { name: 'Carrots', quantity: '4 carrots', isHalfUsed: true, remainingFraction: 0.5 },
  ]);
  assert.equal(need.plannedQuantity, 2);
  assert.equal(need.pantryQuantity, 2);
  assert.equal(need.fullyCovered, true);
});

test('items with no planned use receive a clear gentle nudge', () => {
  const need = calculateGroceryNeed('Coffee', meals, []);
  assert.equal(need.noMealUses, true);
  assert.equal(need.buyQuantity, null);
  assert.equal(need.usageLabel, 'No planned meal uses this yet.');
});

test('ingredient matching ignores plural endings and prep words', () => {
  assert.equal(ingredientsMatch('Baby spinach', '1 cup chopped baby spinach'), true);
  assert.equal(ingredientsMatch('Onions', '1 onion'), true);
});
