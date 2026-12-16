import type { CheaperSwapEvent, FoodUseEvent, PurchaseEvent } from './food-history';
import { calculateSavingsBreakdown } from './food-history.ts';

export interface SavingsGoal {
  id: string;
  name: string;
  targetAmount: number;
  createdAt: string;
  isActive: boolean;
  emoji?: string;
  photoUrl?: string;
  includeTargetOnRecap?: boolean;
}

export interface SavingsGoalProgress {
  saved: number;
  target: number;
  percent: number;
  reached: boolean;
  remaining: number;
}

export function savingsGoalProgress(
  goal: SavingsGoal,
  input: { purchases: PurchaseEvent[]; foodUses: FoodUseEvent[]; cheaperSwaps: CheaperSwapEvent[] },
  today?: string,
): SavingsGoalProgress {
  const breakdown = calculateSavingsBreakdown(input, 'all-time', today, goal.createdAt.slice(0, 10));
  const saved = Math.min(goal.targetAmount, Math.max(0, breakdown.totalSaved));
  const percent = goal.targetAmount > 0
    ? Math.min(100, Math.floor((saved / goal.targetAmount) * 100))
    : 0;
  return {
    saved,
    target: goal.targetAmount,
    percent,
    reached: breakdown.totalSaved >= goal.targetAmount,
    remaining: Math.max(0, goal.targetAmount - breakdown.totalSaved),
  };
}

export function crossedGoalMilestones(previousPercent: number, nextPercent: number): number[] {
  return [25, 50, 75].filter((milestone) =>
    previousPercent < milestone && nextPercent >= milestone,
  );
}
