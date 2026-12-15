import assert from 'node:assert/strict';
import test from 'node:test';
import {
  buildWasteStats,
  buildWeeklyRecap,
  createFoodUseEvent,
  freshnessFor,
  initialFreshness,
  updateFreshness,
  weeklyRecapShareText,
  type FoodUseEvent,
  type MealMadeEvent,
  type PurchaseEvent,
} from './food-history.ts';

test('new perishable items get a category-aware freshness estimate', () => {
  const freshness = initialFreshness({ name: 'Baby spinach', category: 'Produce' }, '2026-01-01');
  assert.deepEqual(freshness, {
    addedAt: '2026-01-01',
    freshUntil: '2026-01-05',
    freshnessEstimateSource: 'estimated',
  });
  assert.equal(freshnessFor(freshness, '2026-01-02').status, 'soon');
  assert.deepEqual(freshnessFor({ addedAt: undefined, freshUntil: undefined }, '2026-01-02'), {
    status: 'unknown',
    daysRemaining: null,
  });
});

test('unknown categories stay unknown and manual dates are preserved', () => {
  const household = initialFreshness({ name: 'Dish soap', category: 'Household' }, '2026-01-01');
  assert.equal(household.freshUntil, null);
  const manual = updateFreshness({ name: 'Baby spinach', category: 'Produce' }, '2026-01-02', '2026-01-10');
  assert.equal(manual.freshUntil, '2026-01-10');
  assert.equal(manual.freshnessEstimateSource, 'manual');
});

test('food use records whether the item was used before its estimate', () => {
  const before = createFoodUseEvent({
    id: 'spinach',
    name: 'Baby spinach',
    category: 'Produce',
    quantity: '1 bag',
    iconKey: 'leaf',
    addedAt: '2026-12-01',
    freshUntil: '2026-12-16',
  }, new Date('2026-12-14T12:00:00'));
  const after = createFoodUseEvent({
    id: 'old-bread',
    name: 'Sourdough',
    category: 'Bakery',
    quantity: '1 loaf',
    iconKey: 'bread',
    addedAt: '2026-12-01',
    freshUntil: '2026-12-10',
  }, new Date('2026-12-14T12:00:00'));
  const leftover = createFoodUseEvent({
    id: 'leftover-soup',
    name: 'Tomato soup',
    category: 'Other',
    quantity: '1 container',
    iconKey: 'soup',
    addedAt: '2026-12-12',
    freshUntil: '2026-12-15',
    isLeftover: true,
  }, new Date('2026-12-14T12:00:00'));
  assert.equal(before.freshnessAtUse, 'before');
  assert.equal(after.freshnessAtUse, 'after');
  assert.equal(before.disposition, 'used');
  assert.equal(leftover.isLeftover, true);
});

test('tossed partial items record only the estimated value of what remained', () => {
  const tossed = createFoodUseEvent({
    id: 'half-milk',
    name: 'Milk',
    category: 'Dairy',
    quantity: '1 carton',
    iconKey: 'milk',
    addedAt: '2026-12-01',
    freshUntil: '2026-12-10',
    estimatedCost: 6,
    remainingFraction: 0.5,
    isHalfUsed: true,
  }, new Date('2026-12-14T12:00:00'), 'tossed');
  assert.equal(tossed.disposition, 'tossed');
  assert.equal(tossed.estimatedCost, 3);
});

test('waste totals distinguish rescued food, tossed food, and duplicate purchases skipped', () => {
  const recap = buildWeeklyRecap({
    purchases: [],
    foodUses: [
      { id: 'rescued', pantryItemId: 'spinach', name: 'Spinach', category: 'Produce', quantity: '1 bag', usedAt: '2026-12-14', freshnessAtUse: 'before', estimatedCost: 4 },
      { id: 'tossed', pantryItemId: 'milk', name: 'Milk', category: 'Dairy', quantity: '1 carton', usedAt: '2026-12-15', freshnessAtUse: 'after', disposition: 'tossed', estimatedCost: 2 },
    ],
    mealsMade: [],
    overbuyAvoided: [{ id: 'saved', itemName: 'Bananas', avoidedAt: '2026-12-14', estimatedCost: 2.5 }],
    currentBudget: 85,
    weekStart: '2026-12-14',
  });
  assert.equal(recap.rescuedItems, 1);
  assert.equal(recap.rescuedCost, 4);
  assert.equal(recap.tossedItems, 1);
  assert.equal(recap.wastedCost, 2);
  assert.equal(recap.moneySaved, 2.5);
  assert.equal(recap.noWasteWeek, false);
});

test('no-waste streak counts consecutive active weeks and stops at a logged toss', () => {
  const input = {
    foodUses: [
      { id: 'use-now', pantryItemId: 'greens', name: 'Greens', category: 'Produce' as const, quantity: '1 bag', usedAt: '2026-12-14', freshnessAtUse: 'before' as const },
      { id: 'use-last-week', pantryItemId: 'tomatoes', name: 'Tomatoes', category: 'Produce' as const, quantity: '1 pint', usedAt: '2026-12-07', freshnessAtUse: 'before' as const },
    ],
    overbuyAvoided: [],
    purchases: [
      { id: 'this-week', purchasedAt: '2026-12-14', items: [], estimatedTotal: 10, weeklyBudget: 85 },
      { id: 'last-week', purchasedAt: '2026-12-07', items: [], estimatedTotal: 10, weeklyBudget: 85 },
    ],
    mealsMade: [],
    today: '2026-12-14',
  };
  assert.equal(buildWasteStats(input).noWasteStreak, 2);
  assert.equal(buildWasteStats({ ...input, foodUses: [
    ...input.foodUses,
    { id: 'toss-last-week', pantryItemId: 'milk', name: 'Milk', category: 'Dairy' as const, quantity: '1 carton', usedAt: '2026-12-08', freshnessAtUse: 'after' as const, disposition: 'tossed' as const },
  ] }).noWasteStreak, 1);
});

test('weekly recap filters by week and separates actual from estimated spending', () => {
  const purchases: PurchaseEvent[] = [
    {
      id: 'actual-trip',
      purchasedAt: '2026-12-14T15:00:00',
      items: [],
      estimatedTotal: 42,
      actualTotal: 40,
      weeklyBudget: 85,
    },
    {
      id: 'estimate-trip',
      purchasedAt: '2026-12-16T11:00:00',
      items: [],
      estimatedTotal: 10,
      weeklyBudget: 85,
    },
    {
      id: 'last-week',
      purchasedAt: '2026-12-13T11:00:00',
      items: [],
      estimatedTotal: 90,
      weeklyBudget: 80,
    },
  ];
  const foodUses: FoodUseEvent[] = [
    {
      id: 'use-soon',
      pantryItemId: 'tomato',
      name: 'Tomatoes',
      category: 'Produce',
      quantity: '3',
      usedAt: '2026-12-15',
      freshUntil: '2026-12-16',
      freshnessAtUse: 'before',
    },
    {
      id: 'use-unknown',
      pantryItemId: 'coffee',
      name: 'Coffee',
      category: 'Pantry',
      quantity: '1 bag',
      usedAt: '2026-12-15',
      freshnessAtUse: 'unknown',
    },
  ];
  const mealsMade: MealMadeEvent[] = [
    {
      id: 'meal-1',
      mealId: 'soup',
      name: 'Tomato soup',
      category: 'soup',
      ingredients: ['Tomatoes', 'Onion', 'Tomatoes'],
      prepMinutes: 30,
      planDate: '2026-12-14',
      madeAt: '2026-12-14',
    },
    {
      id: 'meal-2',
      mealId: 'soup',
      name: 'Tomato soup',
      category: 'soup',
      ingredients: ['Tomatoes', 'Onion'],
      prepMinutes: 30,
      planDate: '2026-12-17',
      madeAt: '2026-12-17',
    },
  ];

  const recap = buildWeeklyRecap({
    purchases,
    foodUses,
    mealsMade,
    currentBudget: 100,
    weekStart: '2026-12-14',
  });

  assert.equal(recap.weekEnd, '2026-12-20');
  assert.equal(recap.actualSpend, 40);
  assert.equal(recap.estimatedSpend, 10);
  assert.equal(recap.totalSpend, 50);
  assert.equal(recap.weeklyBudget, 85);
  assert.equal(recap.usedBeforeFreshness, 1);
  assert.equal(recap.totalFoodUses, 2);
  assert.equal(recap.actualPurchaseCount, 1);
  assert.equal(recap.estimatedPurchaseCount, 1);
  assert.equal(recap.topMeals[0]?.name, 'Tomato soup');
  assert.equal(recap.topMeals[0]?.count, 2);
  assert.deepEqual(recap.topIngredients, [
    { name: 'Onion', count: 2 },
    { name: 'Tomatoes', count: 2 },
  ]);
  assert.match(weeklyRecapShareText(recap), /Estimated spending: \$50\.00 of a \$85\.00 budget/);
});

test('a week without recorded events uses an honest empty state', () => {
  const recap = buildWeeklyRecap({
    purchases: [],
    foodUses: [],
    mealsMade: [],
    currentBudget: 90,
    weekStart: '2026-12-14',
  });
  assert.equal(recap.hasActivity, false);
  assert.equal(recap.totalSpend, 0);
  assert.equal(recap.weeklyBudget, 90);
  assert.deepEqual(recap.topMeals, []);
  assert.deepEqual(recap.topIngredients, []);
});
