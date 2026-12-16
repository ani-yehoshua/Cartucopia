import assert from 'node:assert/strict';
import test from 'node:test';
import { fridgeFirstFit, ingredientDisplayName, missingGroceriesForMeal, orderFridgeFirst } from './fridge-first.ts';
import type { FridgeFirstPantryItem } from './fridge-first.ts';

const today = '2026-12-15';
const pantry: FridgeFirstPantryItem[] = [
  { name: 'Baby spinach', category: 'Produce', addedAt: '2026-12-10', freshUntil: '2026-12-16', estimatedCost: 4, remainingFraction: 0.5 },
  { name: 'Chickpeas', category: 'Pantry', addedAt: '2026-12-01', freshUntil: null, estimatedCost: 2 },
  { name: 'Lemons', category: 'Produce', addedAt: '2026-12-12', freshUntil: '2026-12-25', estimatedCost: 3 },
];

test('ingredient names lose amounts, units, and notes', () => {
  assert.equal(ingredientDisplayName('2 cups baby spinach, washed'), 'Baby spinach');
  assert.equal(ingredientDisplayName('1 (15 oz) can chickpeas'), 'Chickpeas');
  assert.equal(ingredientDisplayName('Feta'), 'Feta');
});

test('fit counts pantry food used, skips staples, and estimates savings from remaining value', () => {
  const fit = fridgeFirstFit({ ingredients: ['Spinach', 'Chickpeas', 'Olive oil', 'Salt', 'Feta'] }, pantry, today);
  assert.deepEqual(fit.usedPantryNames.sort(), ['Baby spinach', 'Chickpeas']);
  assert.deepEqual(fit.missingIngredients, ['Feta']);
  assert.equal(fit.savesAbout, 4); // half a $4 bag of spinach + $2 chickpeas
  assert.ok(fit.urgency > 0);
});

test('deck leads with food that is about to go off and weaves in a few new ideas', () => {
  const meals = [
    { id: 'lemon-pasta', name: 'Lemon pasta', ingredients: ['Lemons', 'Pasta'] },
    { id: 'spinach-curry', name: 'Spinach curry', ingredients: ['Spinach', 'Chickpeas'] },
    { id: 'tacos', name: 'Tacos', ingredients: ['Tortillas', 'Beef'] },
    { id: 'ramen', name: 'Ramen', ingredients: ['Noodles', 'Egg'] },
    { id: 'pizza', name: 'Pizza', ingredients: ['Dough', 'Mozzarella'] },
    { id: 'burgers', name: 'Burgers', ingredients: ['Buns', 'Beef'] },
    { id: 'sushi', name: 'Sushi', ingredients: ['Rice', 'Nori'] },
  ];
  const deck = orderFridgeFirst(meals, pantry, { today, newCardEvery: 1, maxNewCards: 3 });
  assert.equal(deck[0].id, 'spinach-curry');
  assert.equal(deck[0].isSomethingNew, false);
  assert.equal(deck[1].isSomethingNew, true);
  assert.equal(deck.filter((card) => card.isSomethingNew).length, 3);
  assert.equal(deck.length, 5);
});

test('with an empty pantry every meal stays in the deck', () => {
  const meals = [{ id: 'a', name: 'A', ingredients: ['Rice'] }, { id: 'b', name: 'B', ingredients: ['Beans'] }];
  assert.equal(orderFridgeFirst(meals, []).length, 2);
});

test('a matched dinner only adds what the pantry and list do not already cover', () => {
  const missing = missingGroceriesForMeal(
    ['2 cups spinach', 'Chickpeas', '1 cup feta', 'Salt', 'Red onion', 'Feta cheese'],
    pantry.map((item) => item.name),
    ['Red onion'],
  );
  assert.deepEqual(missing, ['Feta']);
});
