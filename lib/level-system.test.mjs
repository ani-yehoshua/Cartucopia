import assert from 'node:assert/strict';
import { test } from 'node:test';
import { calculateHouseholdLevelProgress } from './level-system.ts';

test('awards household points once per under-budget week and for food-saving actions', () => {
  const progress = calculateHouseholdLevelProgress({
    purchases: [
      { id: 'trip-1', purchasedAt: '2026-12-14', items: [], estimatedTotal: 40, actualTotal: 35, weeklyBudget: 60 },
      { id: 'trip-2', purchasedAt: '2026-12-16', items: [], estimatedTotal: 20, weeklyBudget: 60 },
      { id: 'trip-3', purchasedAt: '2026-12-21', items: [], estimatedTotal: 90, weeklyBudget: 85 },
    ],
    overbuyAvoided: [{ id: 'avoided-1', itemName: 'Spinach', avoidedAt: '2026-12-14', estimatedCost: 4.75 }],
    foodUses: [
      { id: 'used-1', pantryItemId: 'one', name: 'Spinach', category: 'Produce', quantity: '1 bag', usedAt: '2026-12-14', freshnessAtUse: 'before', disposition: 'used' },
      { id: 'used-2', pantryItemId: 'two', name: 'Carrots', category: 'Produce', quantity: '2', usedAt: '2026-12-16', freshnessAtUse: 'after', disposition: 'used', isLeftover: true },
      { id: 'used-3', pantryItemId: 'three', name: 'Rice', category: 'Pantry', quantity: '1 cup', usedAt: '2026-12-17', freshnessAtUse: 'unknown', disposition: 'used' },
      { id: 'tossed-1', pantryItemId: 'four', name: 'Berries', category: 'Produce', quantity: '1 box', usedAt: '2026-12-22', freshnessAtUse: 'after', disposition: 'tossed' },
    ],
  });

  assert.equal(progress.pointsFromBudgetWeeks, 40);
  assert.equal(progress.pointsFromMoneySaved, 9);
  assert.equal(progress.pointsFromFoodUsed, 35);
  assert.equal(progress.pointsFromNoWasteWeeks, 20);
  assert.equal(progress.pointsFromLeftovers, 15);
  assert.equal(progress.totalPoints, 119);
  assert.equal(progress.level, 2);
  assert.equal(progress.levelName, 'Pantry Picker');
  assert.equal(progress.pointsToNextLevel, 131);
});

test('continues leveling beyond the named milestones', () => {
  const progress = calculateHouseholdLevelProgress({
    purchases: [{ id: 'large-week', purchasedAt: '2026-12-14', items: [], estimatedTotal: 10, weeklyBudget: 10 }],
    overbuyAvoided: [{ id: 'large-savings', itemName: 'Onions', avoidedAt: '2026-12-14', estimatedCost: 3_030 }],
    foodUses: [],
  });

  assert.equal(progress.level, 13);
  assert.equal(progress.levelName, 'Cartucopia Keeper');
  assert.equal(progress.progressPercent, 25);
});
