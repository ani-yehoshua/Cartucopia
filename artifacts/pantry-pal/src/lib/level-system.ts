import type { FoodUseEvent, OverbuyAvoidedEvent, PurchaseEvent } from './food-history';
import { mondayOf } from './food-history.ts';

export interface HouseholdLevelProgress {
  totalPoints: number;
  level: number;
  levelName: string;
  badge: 'sprout' | 'basket' | 'leftovers' | 'budget' | 'fridge' | 'sparkle' | 'harvest' | 'cornucopia';
  currentThreshold: number;
  nextThreshold: number;
  pointsToNextLevel: number;
  progressPercent: number;
  pointsFromBudgetWeeks: number;
  pointsFromMoneySaved: number;
  pointsFromFoodUsed: number;
  pointsFromNoWasteWeeks: number;
  pointsFromLeftovers: number;
}

const LEVELS = [
  { threshold: 0, name: 'Fresh Sprout', badge: 'sprout' },
  { threshold: 100, name: 'Pantry Picker', badge: 'basket' },
  { threshold: 250, name: 'Leftover Legend', badge: 'leftovers' },
  { threshold: 450, name: 'Budget Bloom', badge: 'budget' },
  { threshold: 700, name: 'Fridge Friend', badge: 'fridge' },
  { threshold: 1_000, name: 'Waste-Wise Wizard', badge: 'sparkle' },
  { threshold: 1_400, name: 'Harvest Hero', badge: 'harvest' },
  { threshold: 1_900, name: 'Cartucopia Keeper', badge: 'cornucopia' },
] as const;
const POINTS_PER_LEVEL_AFTER_LAST = 800;

type LevelInput = {
  purchases: PurchaseEvent[];
  overbuyAvoided: OverbuyAvoidedEvent[];
  foodUses: FoodUseEvent[];
};

function pointsForBudgetWeeks(purchases: PurchaseEvent[]): number {
  const weeks = new Map<string, PurchaseEvent[]>();
  for (const purchase of purchases.filter((event) => !event.isDemo)) {
    const week = mondayOf(purchase.purchasedAt.slice(0, 10));
    const current = weeks.get(week) ?? [];
    current.push(purchase);
    weeks.set(week, current);
  }

  let points = 0;
  for (const events of weeks.values()) {
    const spend = events.reduce((sum, event) => sum + (event.actualTotal ?? event.estimatedTotal), 0);
    const budget = [...events].sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt))[0]?.weeklyBudget ?? 0;
    if (events.length > 0 && spend <= budget) points += 40;
  }
  return points;
}

function pointsForNoWasteWeeks(foodUses: FoodUseEvent[]): number {
  const weeks = new Map<string, FoodUseEvent[]>();
  for (const event of foodUses.filter((item) => !item.isDemo)) {
    const week = mondayOf(event.usedAt.slice(0, 10));
    const current = weeks.get(week) ?? [];
    current.push(event);
    weeks.set(week, current);
  }
  return [...weeks.values()].filter((events) =>
    events.some((event) => event.disposition !== 'tossed') &&
    events.every((event) => event.disposition !== 'tossed'),
  ).length * 20;
}

function levelForPoints(totalPoints: number) {
  let levelIndex = 0;
  for (let index = 1; index < LEVELS.length; index += 1) {
    if (totalPoints < LEVELS[index].threshold) break;
    levelIndex = index;
  }

  if (levelIndex === LEVELS.length - 1 && totalPoints >= LEVELS[levelIndex].threshold) {
    const extraLevels = Math.floor(
      (totalPoints - LEVELS[levelIndex].threshold) / POINTS_PER_LEVEL_AFTER_LAST,
    );
    const currentThreshold = LEVELS[levelIndex].threshold + extraLevels * POINTS_PER_LEVEL_AFTER_LAST;
    const nextThreshold = currentThreshold + POINTS_PER_LEVEL_AFTER_LAST;
    return {
      level: levelIndex + 1 + extraLevels,
      levelName: LEVELS[levelIndex].name,
      badge: LEVELS[levelIndex].badge,
      currentThreshold,
      nextThreshold,
    };
  }

  const current = LEVELS[levelIndex];
  const next = LEVELS[levelIndex + 1];
  return {
    level: levelIndex + 1,
    levelName: current.name,
    badge: current.badge,
    currentThreshold: current.threshold,
    nextThreshold: next.threshold,
  };
}

export function calculateHouseholdLevelProgress(input: LevelInput): HouseholdLevelProgress {
  const purchases = input.purchases.filter((event) => !event.isDemo);
  const swapsAndAvoided = input.overbuyAvoided.filter((event) => !event.isDemo);
  const foodUses = input.foodUses.filter((event) => !event.isDemo);
  const pointsFromBudgetWeeks = pointsForBudgetWeeks(purchases);
  const pointsFromMoneySaved = Math.floor(
    swapsAndAvoided.reduce((sum, event) => sum + Math.max(0, event.estimatedCost), 0) * 2,
  );
  const usedEvents = foodUses.filter((event) => event.disposition !== 'tossed');
  const pointsFromFoodUsed = usedEvents.length * 10 +
    usedEvents.filter((event) => event.freshnessAtUse === 'before').length * 5;
  const pointsFromNoWasteWeeks = pointsForNoWasteWeeks(foodUses);
  const pointsFromLeftovers = usedEvents.filter((event) => event.isLeftover).length * 15;
  const totalPoints = pointsFromBudgetWeeks + pointsFromMoneySaved + pointsFromFoodUsed +
    pointsFromNoWasteWeeks + pointsFromLeftovers;
  const current = levelForPoints(totalPoints);

  return {
    totalPoints,
    ...current,
    pointsToNextLevel: current.nextThreshold - totalPoints,
    progressPercent: Math.min(100, Math.max(0, Math.round(
      ((totalPoints - current.currentThreshold) /
        (current.nextThreshold - current.currentThreshold)) * 100,
    ))),
    pointsFromBudgetWeeks,
    pointsFromMoneySaved,
    pointsFromFoodUsed,
    pointsFromNoWasteWeeks,
    pointsFromLeftovers,
  };
}
