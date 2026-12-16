import assert from 'node:assert/strict';
import test from 'node:test';
import { calculateSavingsBreakdown, buildWasteStats } from './food-history.ts';
import type { FoodUseEvent, PurchaseEvent } from './food-history.ts';
import { crossedGoalMilestones, savingsGoalProgress } from './savings-goals.ts';

const today = '2026-12-15';
const purchase = (id: string, date: string, spent: number, budget: number, isDemo = false): PurchaseEvent =>
  ({ id, purchasedAt: date, items: [], estimatedTotal: spent, actualTotal: spent, weeklyBudget: budget, isDemo });
const rescued = (id: string, date: string, cost: number, isDemo = false): FoodUseEvent =>
  ({ id, pantryItemId: id, name: 'Spinach', category: 'Produce', quantity: '1', usedAt: date, freshUntil: date, freshnessAtUse: 'before', disposition: 'used', estimatedCost: cost, isDemo });

test('savings exclude demo data and respect the chosen period', () => {
  const input = {
    purchases: [purchase('now', '2026-12-14', 60, 80), purchase('old', '2026-11-02', 50, 80), purchase('demo', '2026-12-14', 10, 80, true)],
    foodUses: [rescued('r1', '2026-12-15', 3), rescued('demo-r', '2026-12-15', 9, true)],
    cheaperSwaps: [],
  };
  const week = calculateSavingsBreakdown(input, 'week', today);
  assert.equal(week.rescuedFoodValue, 3);
  assert.equal(week.totalSaved, 20); // $20 under budget, with the $3 rescue reserved inside it
  const allTime = calculateSavingsBreakdown(input, 'all-time', today);
  assert.equal(allTime.totalSaved, 50);
});

test('goal progress only counts savings since the goal was created', () => {
  const goal = { id: 'g', name: 'Lake trip', targetAmount: 40, createdAt: '2026-12-01T10:00:00Z', isActive: true };
  const progress = savingsGoalProgress(goal, {
    purchases: [purchase('before-goal', '2026-11-20', 10, 80), purchase('after-goal', '2026-12-14', 70, 80)],
    foodUses: [], cheaperSwaps: [],
  }, today);
  assert.equal(progress.saved, 10);
  assert.equal(progress.percent, 25);
  assert.equal(progress.reached, false);
});

test('milestones fire for each threshold crossed and never twice', () => {
  assert.deepEqual(crossedGoalMilestones(10, 60), [25, 50]);
  assert.deepEqual(crossedGoalMilestones(50, 74), []);
  assert.deepEqual(crossedGoalMilestones(74, 75), [75]);
});

test('demo food uses never build a no-waste streak', () => {
  const stats = buildWasteStats({ foodUses: [rescued('demo', today, 2, true)], overbuyAvoided: [], purchases: [], mealsMade: [], today });
  assert.equal(stats.noWasteStreak, 0);
});
