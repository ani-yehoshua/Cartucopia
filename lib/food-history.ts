export type PantryCategory =
  | 'Produce'
  | 'Dairy'
  | 'Pantry'
  | 'Protein'
  | 'Bakery'
  | 'Household'
  | 'Other';

export type FreshnessEstimateSource = 'estimated' | 'manual';
export type FreshnessStatus = 'unknown' | 'fresh' | 'soon' | 'past';

export interface FreshnessItem {
  id: string;
  name: string;
  category: PantryCategory;
  quantity: string;
  iconKey: string;
  addedAt?: string;
  freshUntil?: string | null;
  freshnessEstimateSource?: FreshnessEstimateSource;
  estimatedCost?: number;
  remainingFraction?: number;
  isHalfUsed?: boolean;
  isLeftover?: boolean;
}

export interface PurchasedItem {
  id: string;
  name: string;
  category: string;
  quantity: string;
  store: string;
  estimatedPrice: number;
  iconKey: string;
}

export interface PurchaseEvent {
  id: string;
  purchasedAt: string;
  items: PurchasedItem[];
  estimatedTotal: number;
  actualTotal?: number;
  weeklyBudget: number;
  store?: string;
  source?: 'weekly-list' | 'manual' | 'receipt';
  note?: string;
}

export interface FoodUseEvent {
  id: string;
  pantryItemId: string;
  name: string;
  category: PantryCategory;
  quantity: string;
  usedAt: string;
  freshUntil?: string | null;
  freshnessAtUse: 'before' | 'after' | 'unknown';
  disposition?: 'used' | 'tossed';
  estimatedCost?: number;
  isLeftover?: boolean;
}

export interface OverbuyAvoidedEvent {
  id: string;
  itemName: string;
  avoidedAt: string;
  estimatedCost: number;
}

export interface MealMadeEvent {
  id: string;
  mealId: string;
  name: string;
  category: string;
  ingredients: string[];
  prepMinutes: number;
  planDate: string;
  madeAt: string;
}

export interface CountedName {
  name: string;
  count: number;
}

export interface WeeklyRecap {
  weekStart: string;
  weekEnd: string;
  topMeals: CountedName[];
  topIngredients: CountedName[];
  ingredientSource: 'meals' | 'pantry' | 'none';
  actualSpend: number;
  estimatedSpend: number;
  totalSpend: number;
  weeklyBudget: number;
  usedBeforeFreshness: number;
  totalFoodUses: number;
  rescuedItems: number;
  rescuedCost: number;
  tossedItems: number;
  wastedCost: number;
  overbuyAvoided: number;
  moneySaved: number;
  noWasteStreak: number;
  noWasteWeek: boolean;
  mealCount: number;
  purchaseCount: number;
  actualPurchaseCount: number;
  estimatedPurchaseCount: number;
  hasActivity: boolean;
}

export interface WasteStats {
  moneySaved: number;
  foodRescued: number;
  wasteAvoided: number;
  wasteCost: number;
  noWasteStreak: number;
}

const DAY_MS = 24 * 60 * 60 * 1000;

export function localDateKey(date = new Date()): string {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
}

export function addDays(dateKey: string, days: number): string {
  const date = new Date(`${dateKey}T12:00:00`);
  if (Number.isNaN(date.getTime())) return '';
  date.setDate(date.getDate() + days);
  return localDateKey(date);
}

function utcDay(dateKey: string): number | null {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateKey)) return null;
  const timestamp = Date.parse(`${dateKey}T00:00:00Z`);
  return Number.isNaN(timestamp) ? null : Math.floor(timestamp / DAY_MS);
}

export function estimateFreshnessDays(name: string, category: PantryCategory): number | null {
  const item = name.toLocaleLowerCase();
  if (category === 'Household' || category === 'Other') return null;
  if (/\b(chicken|beef|pork|turkey|fresh fish|salmon|shrimp|seafood)\b/.test(item)) return 2;
  if (/\b(basil|cilantro|parsley|fresh herbs?)\b/.test(item)) return 5;
  if (/\b(spinach|lettuce|salad greens|berries|strawberries|raspberries|mushrooms?)\b/.test(item)) return 4;
  if (/\b(milk|yogurt|cream|cottage cheese)\b/.test(item)) return 7;
  if (/\b(cheese|eggs?)\b/.test(item)) return item.includes('egg') ? 21 : 14;
  if (/\b(bread|sourdough|bagel|bakery)\b/.test(item) || category === 'Bakery') return 5;
  if (/\b(avocado|banana|tomato|cucumber|bell pepper)\b/.test(item)) return 7;
  if (/\b(carrot|potato|onion|apple|lemon|citrus|garlic)\b/.test(item)) return 21;
  if (/\b(canned|can of)\b/.test(item)) return 180;

  switch (category) {
    case 'Produce':
      return 7;
    case 'Dairy':
      return 7;
    case 'Protein':
      return 3;
    case 'Pantry':
      return 90;
    default:
      return null;
  }
}

export function initialFreshness(
  item: Pick<FreshnessItem, 'name' | 'category'>,
  addedAt = localDateKey(),
): Pick<FreshnessItem, 'addedAt' | 'freshUntil' | 'freshnessEstimateSource'> {
  const days = estimateFreshnessDays(item.name, item.category);
  return {
    addedAt,
    freshUntil: days === null ? null : addDays(addedAt, days),
    freshnessEstimateSource: 'estimated',
  };
}

export function updateFreshness(
  item: Pick<FreshnessItem, 'name' | 'category'>,
  addedAt: string,
  freshUntil?: string,
): Pick<FreshnessItem, 'addedAt' | 'freshUntil' | 'freshnessEstimateSource'> {
  if (!addedAt) return { addedAt: undefined, freshUntil: null, freshnessEstimateSource: undefined };
  if (freshUntil) {
    return { addedAt, freshUntil, freshnessEstimateSource: 'manual' };
  }
  return initialFreshness(item, addedAt);
}

export function freshnessFor(
  item: Pick<FreshnessItem, 'addedAt' | 'freshUntil'>,
  today = localDateKey(),
): { status: FreshnessStatus; daysRemaining: number | null } {
  if (!item.addedAt || !item.freshUntil) return { status: 'unknown', daysRemaining: null };
  const target = utcDay(item.freshUntil);
  const current = utcDay(today);
  if (target === null || current === null) return { status: 'unknown', daysRemaining: null };
  const daysRemaining = target - current;
  if (daysRemaining < 0) return { status: 'past', daysRemaining };
  if (daysRemaining <= 3) return { status: 'soon', daysRemaining };
  return { status: 'fresh', daysRemaining };
}

export function createFoodUseEvent(
  item: FreshnessItem,
  now = new Date(),
  disposition: 'used' | 'tossed' = 'used',
): FoodUseEvent {
  const usedAt = localDateKey(now);
  let freshnessAtUse: FoodUseEvent['freshnessAtUse'] = 'unknown';
  if (item.addedAt && item.freshUntil) {
    freshnessAtUse = usedAt <= item.freshUntil ? 'before' : 'after';
  }
  return {
    id: crypto.randomUUID(),
    pantryItemId: item.id,
    name: item.name,
    category: item.category,
    quantity: item.quantity,
    usedAt,
    freshUntil: item.freshUntil ?? null,
    freshnessAtUse,
    disposition,
    isLeftover: item.isLeftover === true,
    estimatedCost: item.estimatedCost === undefined
      ? undefined
      : Math.max(0, item.estimatedCost * (item.remainingFraction ?? 1)),
  };
}

export function createMealMadeEvent(
  meal: { id: string; name: string; category: string; ingredients: string[]; prepMinutes: number },
  planDate: string,
  now = new Date(),
): MealMadeEvent {
  return {
    id: crypto.randomUUID(),
    mealId: meal.id,
    name: meal.name,
    category: meal.category,
    ingredients: meal.ingredients,
    prepMinutes: meal.prepMinutes,
    planDate,
    madeAt: localDateKey(now),
  };
}

export function mondayOf(dateKey: string): string {
  const date = new Date(`${dateKey}T12:00:00`);
  if (Number.isNaN(date.getTime())) return localDateKey();
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return localDateKey(date);
}

function inWeek(dateKey: string, start: string, end: string): boolean {
  return dateKey >= start && dateKey <= end;
}

function countNames(values: string[]): CountedName[] {
  const counts = new Map<string, CountedName>();
  for (const value of values) {
    const name = value.trim();
    if (!name) continue;
    const key = name.toLocaleLowerCase();
    const existing = counts.get(key);
    if (existing) existing.count += 1;
    else counts.set(key, { name, count: 1 });
  }
  return [...counts.values()].sort((a, b) => b.count - a.count || a.name.localeCompare(b.name)).slice(0, 3);
}

export function buildWeeklyRecap(input: {
  purchases: PurchaseEvent[];
  foodUses: FoodUseEvent[];
  mealsMade: MealMadeEvent[];
  overbuyAvoided?: OverbuyAvoidedEvent[];
  currentBudget: number;
  weekStart?: string;
}): WeeklyRecap {
  const weekStart = input.weekStart ?? mondayOf(localDateKey());
  const weekEnd = addDays(weekStart, 6);
  const purchases = input.purchases.filter((event) => inWeek(event.purchasedAt.slice(0, 10), weekStart, weekEnd));
  const foodUses = input.foodUses.filter((event) => inWeek(event.usedAt.slice(0, 10), weekStart, weekEnd));
  const mealsMade = input.mealsMade.filter((event) => inWeek(event.madeAt.slice(0, 10), weekStart, weekEnd));
  const overbuyAvoided = (input.overbuyAvoided ?? []).filter((event) => inWeek(event.avoidedAt.slice(0, 10), weekStart, weekEnd));

  const actualSpend = purchases.reduce((sum, event) => sum + (event.actualTotal ?? 0), 0);
  const estimatedSpend = purchases.reduce((sum, event) => sum + (event.actualTotal === undefined ? event.estimatedTotal : 0), 0);
  const usedItems = foodUses.filter((event) => event.disposition !== 'tossed');
  const rescuedItems = usedItems.filter((event) => event.freshnessAtUse === 'before');
  const tossedItems = foodUses.filter((event) => event.disposition === 'tossed');
  const latestPurchase = [...purchases].sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt))[0];
  const topMeals = countNames(mealsMade.map((event) => event.name));
  const mealIngredients = mealsMade.flatMap((event) => [...new Set(event.ingredients.map((ingredient) => ingredient.trim()).filter(Boolean))]);
  const ingredientSource = mealIngredients.length > 0 ? 'meals' : usedItems.length > 0 ? 'pantry' : 'none';
  const topIngredients = countNames(mealIngredients.length > 0 ? mealIngredients : usedItems.map((event) => event.name));
  const hasActivity = purchases.length + foodUses.length + mealsMade.length + overbuyAvoided.length > 0;

  return {
    weekStart,
    weekEnd,
    topMeals,
    topIngredients,
    ingredientSource,
    actualSpend,
    estimatedSpend,
    totalSpend: actualSpend + estimatedSpend,
    weeklyBudget: latestPurchase?.weeklyBudget ?? input.currentBudget,
    usedBeforeFreshness: rescuedItems.length,
    totalFoodUses: foodUses.length,
    rescuedItems: rescuedItems.length,
    rescuedCost: rescuedItems.reduce((sum, event) => sum + (event.estimatedCost ?? 0), 0),
    tossedItems: tossedItems.length,
    wastedCost: tossedItems.reduce((sum, event) => sum + (event.estimatedCost ?? 0), 0),
    overbuyAvoided: overbuyAvoided.length,
    moneySaved: overbuyAvoided.reduce((sum, event) => sum + event.estimatedCost, 0),
    noWasteStreak: calculateNoWasteStreak(input, weekStart),
    noWasteWeek: foodUses.length > 0 && tossedItems.length === 0,
    mealCount: mealsMade.length,
    purchaseCount: purchases.length,
    actualPurchaseCount: purchases.filter((event) => event.actualTotal !== undefined).length,
    estimatedPurchaseCount: purchases.filter((event) => event.actualTotal === undefined).length,
    hasActivity,
  };
}

export function buildWasteStats(input: {
  foodUses: FoodUseEvent[];
  overbuyAvoided: OverbuyAvoidedEvent[];
  purchases: PurchaseEvent[];
  mealsMade: MealMadeEvent[];
  today?: string;
}): WasteStats {
  const usedItems = input.foodUses.filter((event) => event.disposition !== 'tossed');
  const rescuedItems = usedItems.filter((event) => event.freshnessAtUse === 'before');
  const tossedItems = input.foodUses.filter((event) => event.disposition === 'tossed');
  return {
    moneySaved: input.overbuyAvoided.reduce((sum, event) => sum + event.estimatedCost, 0),
    foodRescued: rescuedItems.length,
    wasteAvoided: rescuedItems.reduce((sum, event) => sum + (event.estimatedCost ?? 0), 0),
    wasteCost: tossedItems.reduce((sum, event) => sum + (event.estimatedCost ?? 0), 0),
    noWasteStreak: calculateNoWasteStreak(input, mondayOf(input.today ?? localDateKey())),
  };
}

function calculateNoWasteStreak(
  input: { foodUses: FoodUseEvent[]; purchases: PurchaseEvent[]; mealsMade: MealMadeEvent[]; overbuyAvoided?: OverbuyAvoidedEvent[] },
  currentWeek: string,
): number {
  const activeWeeks = new Set<string>();
  const wasteWeeks = new Set<string>();
  for (const event of input.foodUses) {
    const week = mondayOf(event.usedAt.slice(0, 10));
    activeWeeks.add(week);
    if (event.disposition === 'tossed') wasteWeeks.add(week);
  }

  let streak = 0;
  let week = currentWeek;
  while (activeWeeks.has(week) && !wasteWeeks.has(week)) {
    streak += 1;
    week = addDays(week, -7);
  }
  return streak;
}

export function weeklyRecapShareText(recap: WeeklyRecap): string {
  const mealLine = recap.topMeals[0]
    ? `Most-made meal: ${recap.topMeals[0].name} (${recap.topMeals[0].count} times).`
    : 'No meals logged yet.';
  const spendLabel = recap.estimatedSpend > 0 ? 'Estimated spending' : 'Spending';
  return [
    `Cartucopia recap · week of ${recap.weekStart}`,
    mealLine,
    `${spendLabel}: $${recap.totalSpend.toFixed(2)} of a $${recap.weeklyBudget.toFixed(2)} budget.`,
    `${recap.usedBeforeFreshness} item${recap.usedBeforeFreshness === 1 ? '' : 's'} used before the freshness estimate.`,
    `Saved $${recap.moneySaved.toFixed(2)} by skipping pantry duplicates; rescued an estimated $${recap.rescuedCost.toFixed(2)} worth of food.`,
    `${recap.tossedItems} toss${recap.tossedItems === 1 ? '' : 'es'} logged · $${recap.wastedCost.toFixed(2)} estimated.`,
    ...(recap.noWasteWeek ? [`No tossed food logged this week${recap.noWasteStreak > 1 ? ` · ${recap.noWasteStreak}-week streak` : ''}.`] : []),
  ].join('\n');
}
