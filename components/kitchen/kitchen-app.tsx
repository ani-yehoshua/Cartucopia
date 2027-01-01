'use client';

import { webOrigin } from '@/lib/platform';
import { MealPhotoField, mealPhotoSrc } from '@/components/meal-photo-field';
import { type FormEvent, type MouseEvent as ReactMouseEvent, type ReactNode, useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { flushSync } from 'react-dom';
import { useSwipeCard } from '@/lib/swipe-card';
import { pantryCount, takeSome } from '@/lib/pantry-count';
import { useQueryClient } from '@tanstack/react-query';
import { ErrorBoundary } from '@/components/error-boundary';
import NotFound from '@/components/kitchen/not-found';
import { Route, Switch, useLocation, Link } from '@/lib/router';
import {
  deleteReceiptUpload, getGetHouseholdQueryKey, getGetHouseholdStateQueryKey,
  useCreateHousehold, useCreateHouseholdInvite, useGetHousehold, useGetHouseholdState,
  useJoinHousehold, useScanPantryPhoto, useSuggestMeals, useRemixPlannedMeal,
  useUpdateHouseholdState,
} from '@/lib/api/client';
import type { AuthUser, HouseholdStateData, HouseholdSummary } from '@/lib/api/client';
import { useAuth } from '@/lib/auth/use-auth';
import { HouseholdAccessScreen } from '@/components/household-access-screen';
import type { HouseholdAccessMode, HouseholdAccessNotice, HouseholdPendingAction, LocalImportCounts } from '@/components/household-access-screen';
import { hasHouseholdStateShape, mergeHouseholdState, mergeHouseholdStatePreferLocal, normalizeHouseholdData } from '@/lib/household-data';
import {
  addDays, buildWasteStats, buildWeeklyRecap, calculateSavingsBreakdown, createFoodUseEvent,
  createMealMadeEvent, freshnessFor, initialFreshness, localDateKey,
  mondayOf, updateFreshness, weeklyRecapShareText,
} from '@/lib/food-history';
import type {
  CheaperSwapEvent, FoodUseEvent, FreshnessEstimateSource, FreshnessItem, MealMadeEvent,
  OverbuyAvoidedEvent, PantryCategory, PurchaseEvent, PurchasedItem, SavingsPeriod, WasteStats, WeeklyRecap,
} from '@/lib/food-history';
import { calculateGroceryNeed, ingredientsMatch } from '@/lib/grocery-planning';
import type { PlanningMeal } from '@/lib/grocery-planning';
import { calculateHouseholdLevelProgress } from '@/lib/level-system';
import type { HouseholdLevelProgress } from '@/lib/level-system';
import type { Meal, MealCategory, PlannedMeal } from '@/lib/meal-types';
import { starterMeals } from '@/lib/starter-meals';
import { SavingsHomeHero } from '@/components/savings-home-hero';
import { MobileBottomTabs } from '@/components/mobile-bottom-tabs';
import { OnboardingPager } from '@/components/onboarding-pager';
import { crossedGoalMilestones, savingsGoalProgress } from '@/lib/savings-goals';
import { SavingsGoalsPanel } from '@/components/savings-goals-panel';
import { RecapShareSheet } from '@/components/recap-share-card';
import type { RecapCardInput } from '@/components/recap-share-card';
import { HouseholdSetupSteps } from '@/components/household-setup-steps';
import { addToStoreList, cleanStoreName, groupByStore, householdStores, prefsForStores, PRICE_GUESS, sameStore, storeForNew, storeOf, storeRole, STORE_CHOICES, STORE_ROLE_LABELS, type StoreRole } from '@/lib/grocery-stores';
import { BodyPortal } from '@/components/body-portal';
import { CelebrationOverlay } from '@/components/celebration-overlay';
import { BottomSheet } from '@/components/bottom-sheet';
import { missingGroceriesForMeal } from '@/lib/fridge-first';
import type { MatchKind } from '@/components/weekly-match-page';
import type { WeeklyPlanningCandidate } from '@/lib/api/client';
import type { SavingsGoal } from '@/lib/savings-goals';
import { PantryFirstPanel, WasteStatsRibbon } from '@/components/waste-prevention-panels';
import { RecipePhotoImportFlow } from '@/components/recipe-photo-import';
import { RecipeLinkImportFlow, RecipeSourceCredit } from '@/components/recipe-link-import';
import { ListImportFlow, type ListImportResultRow, type ListImportTarget } from '@/components/list-import-flow';
import { combineQuantities, matchExisting, nameWithQuantity, parseListText, quantityLabel, sharedLinkFrom } from '@/lib/list-import';
import { MealCategoryArt } from '@/components/meal-category-art';
import WeeklyMatchPage from '@/components/weekly-match-page';
import FriendsPage from '@/components/kitchen/friends-page';
import SpendingPage from '@/components/kitchen/spending-page';
import AccountPage from '@/components/kitchen/account-page';
import { LeaveHousehold } from '@/components/leave-household';
import { ReceiptScanFlow, type ReceiptScanFlowHandle } from '@/components/receipt-scan-flow';
import { applyReceipt, itemKey, receiptPriceFor, type PriceHistoryEntry, type ReceiptReview } from '@/lib/receipt-matching';
import { learnReceiptNames, type ReceiptNameEntry } from '@/lib/receipt-names';
import { acceptDecision, isLoggableSwap, swapToCheaper } from '@/lib/grocery-swaps';
import type { MealSuggestion } from '@/lib/api/client';
import {
  Apple, Refrigerator, RotateCcw, ArrowDown, ArrowUp, ClipboardList, Link2, ArrowLeft, ArrowRight, Camera, Carrot, Check, CheckCircle2, CircleAlert,
  CalendarDays, ChefHat, ChevronDown, CircleDollarSign, Clock3, Coffee, Egg, Fish,
  Copy, Heart, Home, Leaf, ListChecks, LogOut, Mail, Milk, Pencil, Plus, Search, ShoppingBasket,
  ShoppingCart, Soup, Sparkles, Trash2, Upload, UserRound, UsersRound, Wheat, X, RotateCw, ReceiptText
} from 'lucide-react';
import type { MealRemixSuggestion } from '@/lib/api/client';

type Category = PantryCategory;
type PantryItem = FreshnessItem & { isDemo?: boolean };
type MealPlan = Record<string, PlannedMeal>;
type GroceryChoice = { id: string; name: string; category: string; priceEstimate: number; selected: boolean; checked: boolean; store?: string; cheaperAlternative?: string; cheaperPrice?: number; purchasedAt?: string; isDemo?: boolean; originalName?: string; originalPriceEstimate?: number };
/** `store` is the usual stop (first of `stores`); `stores` is every place the household shops. */
type Prefs = { store: string; weeklyBudget: number; stores?: string[]; storeRoles?: Record<string, StoreRole> };
type DemoSession = { id: string; startedAt: string };
type CelebrationKind = 'match' | 'under-budget' | 'goal-milestone' | 'level-up' | 'goal-reached' | 'no-waste-week' | 'streak-record';
type CelebrationScale = 'small' | 'medium' | 'big';
type CelebrationEvent = {
  key: string;
  kind: CelebrationKind;
  scale: CelebrationScale;
  message: string;
  occurredAt: string;
  seenBy: string[];
};
type AppData = {
  pantry: PantryItem[];
  meals: Meal[];
  groceries: GroceryChoice[];
  prefs: Prefs;
  mealPlan: MealPlan;
  purchases: PurchaseEvent[];
  foodUses: FoodUseEvent[];
  mealsMade: MealMadeEvent[];
  overbuyAvoided: OverbuyAvoidedEvent[];
  cheaperSwaps: CheaperSwapEvent[];
  savingsGoals: SavingsGoal[];
  hiddenStarterMealIds: string[];
  demoSession?: DemoSession | null;
  celebrations: CelebrationEvent[];
  bestNoWasteStreak: number;
  /** One entry per item, from receipts; grocery estimates prefer it. */
  priceHistory: PriceHistoryEntry[];
  /** Names the household gave receipt lines (see lib/receipt-names.ts). */
  receiptNames?: ReceiptNameEntry[];
};

const STORAGE = 'pantry-pal-v1';
const LEGACY_OWNER_STORAGE = `${STORAGE}:owner`;
const HOUSEHOLD_REVIEW_STORAGE = `${STORAGE}:household-review`;
const LOCAL_SYNC_STORAGE = `${STORAGE}:sync`;
const initialPantry: PantryItem[] = [
  { id: 'p1', name: 'Avocado', category: 'Produce', quantity: '2 ripe', iconKey: 'avocado' },
  { id: 'p2', name: 'Baby spinach', category: 'Produce', quantity: '1 bag', iconKey: 'leaf' },
  { id: 'p3', name: 'Cherry tomatoes', category: 'Produce', quantity: '1 pint', iconKey: 'tomato' },
  { id: 'p4', name: 'Free-range eggs', category: 'Dairy', quantity: '6 left', iconKey: 'egg' },
  { id: 'p5', name: 'Oat milk', category: 'Dairy', quantity: '1 carton', iconKey: 'milk' },
  { id: 'p6', name: 'Sourdough', category: 'Bakery', quantity: '½ loaf', iconKey: 'bread' },
  { id: 'p7', name: 'Chickpeas', category: 'Pantry', quantity: '2 cans', iconKey: 'bean' },
  { id: 'p8', name: 'Lemons', category: 'Produce', quantity: '3', iconKey: 'lemon' },
];
const initialMeals: Meal[] = starterMeals;
const starterGroceries: GroceryChoice[] = [
  { id: 'g1', name: 'Bananas', category: 'Produce', priceEstimate: 2.49, selected: false, checked: false, cheaperAlternative: 'Seasonal apples', cheaperPrice: 1.79 },
  { id: 'g2', name: 'Greek yogurt', category: 'Dairy', priceEstimate: 5.29, selected: false, checked: false, cheaperAlternative: 'Plain store-brand yogurt', cheaperPrice: 3.49 },
  { id: 'g3', name: 'Pasta', category: 'Pantry', priceEstimate: 3.79, selected: false, checked: false, cheaperAlternative: 'Store-brand pasta', cheaperPrice: 1.49 },
  { id: 'g4', name: 'Chicken thighs', category: 'Protein', priceEstimate: 9.49, selected: false, checked: false, cheaperAlternative: 'Lentils', cheaperPrice: 2.29 },
  { id: 'g5', name: 'Broccoli', category: 'Produce', priceEstimate: 3.19, selected: false, checked: false, cheaperAlternative: 'Frozen broccoli', cheaperPrice: 1.99 },
  { id: 'g6', name: 'Tortillas', category: 'Bakery', priceEstimate: 4.29, selected: false, checked: false, cheaperAlternative: 'Store-brand tortillas', cheaperPrice: 2.49 },
  { id: 'g7', name: 'Avocados', category: 'Produce', priceEstimate: 4.49, selected: false, checked: false, cheaperAlternative: 'Seasonal pears', cheaperPrice: 2.99 },
  { id: 'g8', name: 'Baby spinach', category: 'Produce', priceEstimate: 3.99, selected: false, checked: false, cheaperAlternative: 'Whole head lettuce', cheaperPrice: 1.99 },
  { id: 'g9', name: 'Cherry tomatoes', category: 'Produce', priceEstimate: 4.29, selected: false, checked: false, cheaperAlternative: 'Roma tomatoes', cheaperPrice: 2.49 },
  { id: 'g10', name: 'Eggs', category: 'Dairy', priceEstimate: 4.99, selected: false, checked: false, cheaperAlternative: 'Store-brand eggs', cheaperPrice: 3.49 },
  { id: 'g11', name: 'Oat milk', category: 'Dairy', priceEstimate: 4.49, selected: false, checked: false, cheaperAlternative: 'Store-brand oat milk', cheaperPrice: 3.29 },
  { id: 'g12', name: 'Sourdough', category: 'Bakery', priceEstimate: 5.49, selected: false, checked: false, cheaperAlternative: 'Whole wheat sandwich bread', cheaperPrice: 2.99 },
  { id: 'g13', name: 'Chickpeas', category: 'Pantry', priceEstimate: 2.99, selected: false, checked: false, cheaperAlternative: 'Store-brand chickpeas', cheaperPrice: 1.79 },
  { id: 'g14', name: 'Lemons', category: 'Produce', priceEstimate: 2.49, selected: false, checked: false, cheaperAlternative: 'Bottled lemon juice', cheaperPrice: 1.49 },
  { id: 'g15', name: 'Rice', category: 'Pantry', priceEstimate: 4.29, selected: false, checked: false, cheaperAlternative: 'Store-brand rice', cheaperPrice: 2.49 },
  { id: 'g16', name: 'Salmon', category: 'Protein', priceEstimate: 12.99, selected: false, checked: false, cheaperAlternative: 'Canned tuna', cheaperPrice: 3.49 },
  { id: 'g17', name: 'Carrots', category: 'Produce', priceEstimate: 2.49, selected: false, checked: false, cheaperAlternative: 'Store-brand carrots', cheaperPrice: 1.49 },
  { id: 'g18', name: 'Coffee', category: 'Pantry', priceEstimate: 8.99, selected: false, checked: false, cheaperAlternative: 'Store-brand coffee', cheaperPrice: 5.99 },
];
const storeFactors: Record<string, number> = { 'Trader Joe’s': 1, 'Whole Foods Market': 1.2, Safeway: 1.08, Target: 0.96, Walmart: 0.92, Kroger: 1.02, Aldi: 0.86, Costco: 0.98, 'Local market': 1.05, Other: 1 };
const iconFor = (key: string, size = 22) => {
  const common = { size, strokeWidth: 1.8 };
  const icons: Record<string, ReactNode> = {
    avocado: <Apple {...common} />, tomato: <Apple {...common} />, egg: <Egg {...common} />,
    milk: <Milk {...common} />, bread: <Wheat {...common} />, leaf: <Leaf {...common} />,
    bean: <CircleDollarSign {...common} />, lemon: <Apple {...common} />, carrot: <Carrot {...common} />,
    fish: <Fish {...common} />, coffee: <Coffee {...common} />, soup: <Soup {...common} />,
    household: <Home {...common} />,
    default: <Carrot {...common} />,
  };
  return icons[key] ?? icons.default;
};
const iconKeyFor = (name: string) => {
  const text = name.toLowerCase();
  if (/soap|cleaner|detergent|paper towel|toilet paper|tissue|sponge|trash bag|dishwasher|laundry|shampoo|toothpaste/.test(text)) return 'household';
  if (/avocado|tomato|lemon|apple|banana|berry/.test(text)) return text.includes('avocado') ? 'avocado' : text.includes('lemon') ? 'lemon' : 'tomato';
  if (/egg/.test(text)) return 'egg';
  if (/milk|yogurt|cheese|cream/.test(text)) return 'milk';
  if (/bread|toast|tortilla|pasta|oat/.test(text)) return 'bread';
  if (/spinach|greens|lettuce|herb/.test(text)) return 'leaf';
  if (/chickpea|bean|lentil/.test(text)) return 'bean';
  if (/fish|salmon|tuna/.test(text)) return 'fish';
  if (/carrot|broccoli/.test(text)) return 'carrot';
  return 'default';
};
const categoryGuess = (name: string): Category => {
  const key = iconKeyFor(name);
  if (/soap|cleaner|detergent|paper towel|toilet paper|tissue|sponge|trash bag|dishwasher|laundry|shampoo|toothpaste/i.test(name)) return 'Household';
  if (['avocado', 'tomato', 'lemon', 'leaf', 'carrot'].includes(key)) return 'Produce';
  if (['milk', 'egg'].includes(key)) return 'Dairy';
  if (key === 'bread') return 'Bakery';
  if (key === 'fish') return 'Protein';
  return 'Pantry';
};
/** Reads a one-time query value (from the share target) and removes it from the address bar. */
const takeQueryParam = (key: string): string => {
  if (typeof window === 'undefined') return '';
  const params = new URLSearchParams(window.location.search);
  const value = params.get(key) ?? '';
  if (value) {
    params.delete(key);
    const rest = params.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
  }
  return value;
};
/** Reads a query value once on first render, then tidies it out of the address bar. */
function useQueryParam(key: string): string {
  const [value] = useState(() => typeof window === 'undefined' ? '' : new URLSearchParams(window.location.search).get(key) ?? '');
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (!params.has(key)) return;
    params.delete(key);
    const rest = params.toString();
    window.history.replaceState(window.history.state, '', `${window.location.pathname}${rest ? `?${rest}` : ''}${window.location.hash}`);
  }, [key]);
  return value;
}
/** Rough first guess for a pasted grocery with no receipt price yet; the shopper can edit it. */
const PASTE_PRICE_GUESS: Record<string, number> = { Produce: 2.5, Dairy: 3.5, Protein: 7, Bakery: 4, Pantry: 3.5, Household: 5, Other: 3.5 };
/** Applies a reviewed pasted list to the grocery list or pantry, adding to matching items instead of duplicating. */
function applyListImport(data: AppData, target: ListImportTarget, rows: ListImportResultRow[], store = '', neededNow = true): AppData {
  if (target === 'groceries') {
    const byId = new Map(rows.filter(row => row.mergeWithId).map(row => [row.mergeWithId!, row]));
    const groceries = data.groceries.map(g => byId.has(g.id) ? { ...g, ...(neededNow ? { selected: true, checked: false, purchasedAt: undefined } : {}), ...(store ? { store } : {}) } : g);
    const additions: GroceryChoice[] = rows.filter(row => !row.mergeWithId).map(row => ({
      id: crypto.randomUUID(),
      name: nameWithQuantity(row.name, row.quantity),
      category: row.category,
      priceEstimate: receiptPriceFor(data.priceHistory, row.name)?.lastPrice ?? PASTE_PRICE_GUESS[row.category] ?? 3.5,
      selected: neededNow,
      checked: false,
      store: store || storeForNew(data.prefs, row.category),
    }));
    return { ...data, groceries: [...groceries, ...additions] };
  }
  const byId = new Map(rows.filter(row => row.mergeWithId).map(row => [row.mergeWithId!, row]));
  const pantry = data.pantry.map(item => {
    const row = byId.get(item.id);
    return row ? { ...item, quantity: combineQuantities(item.quantity, row) || item.quantity } : item;
  });
  const additions: PantryItem[] = rows.filter(row => !row.mergeWithId).map(row => ({
    id: crypto.randomUUID(),
    name: row.name,
    category: row.category,
    quantity: row.quantity || '1',
    iconKey: iconKeyFor(row.name),
    ...initialFreshness({ name: row.name, category: row.category }),
  }));
  return { ...data, pantry: [...pantry, ...additions] };
}
/** Typed pantry items as list-import rows, adding to anything already on the shelf. */
function pantryRowsFrom(text: string, pantry: PantryItem[]): ListImportResultRow[] {
  return matchExisting(parseListText(text), pantry).map(row => ({
    name: row.name, quantity: quantityLabel(row), amount: row.amount, unit: row.unit, category: row.category,
    ...(row.mergeWith ? { mergeWithId: row.mergeWith.id } : {}),
  }));
}
/** Share-target landing: a shared link opens the recipe link import, anything else opens the list review. */
function ShareTargetPage() {
  const [, navigate] = useLocation();
  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    const combined = [params.get('title'), params.get('text'), params.get('url')].filter(Boolean).join('\n').trim();
    const link = params.get('url')?.trim() || sharedLinkFrom(combined);
    if (link && sharedLinkFrom(combined) !== null) navigate(`/meals?importLink=${encodeURIComponent(link)}`, { replace: true });
    else if (combined) navigate(`/shop?pasteList=${encodeURIComponent(combined.slice(0, 8000))}`, { replace: true });
    else navigate('/', { replace: true });
  }, [navigate]);
  return <p className="py-16 text-center text-sm text-muted-foreground" data-testid="status-share-opening">Opening what you shared…</p>;
}
const isFoodItem = (item: Pick<PantryItem, 'category' | 'isLeftover'>) => ['Produce', 'Dairy', 'Pantry', 'Protein', 'Bakery'].includes(item.category) || item.isLeftover === true;
function currentWeekMeals(mealPlan: MealPlan): PlanningMeal[] {
  const currentWeek = mondayOf(localDateKey());
  return Object.entries(mealPlan)
    .filter(([date]) => mondayOf(date) === currentWeek)
    .map(([dayKey, meal]) => ({
      dayKey,
      dayLabel: new Date(`${dayKey}T12:00:00`).toLocaleDateString(undefined, { weekday: 'long' }),
      name: meal.name,
      ingredients: meal.ingredients,
    }));
}
/** Saved meals plus any starter dinners the household hasn't hidden. */
function visibleMeals(data: Pick<AppData, 'meals' | 'hiddenStarterMealIds'>): Meal[] {
  const hidden = new Set(data.hiddenStarterMealIds);
  const saved = data.meals.filter(meal => !hidden.has(meal.id));
  const known = new Set(data.meals.map(meal => meal.id));
  const knownNames = new Set(data.meals.map(meal => meal.name.toLocaleLowerCase()));
  const starters = starterMeals.filter(meal => !hidden.has(meal.id) && !known.has(meal.id) && !knownNames.has(meal.name.toLocaleLowerCase()));
  return [...saved, ...starters];
}

function loadData(): AppData {
  try {
    const value = localStorage.getItem(STORAGE);
    if (value) {
      const parsed = JSON.parse(value) as Partial<AppData>;
      return {
        pantry: Array.isArray(parsed.pantry) ? parsed.pantry : initialPantry,
        meals: Array.isArray(parsed.meals) ? parsed.meals : initialMeals,
        groceries: Array.isArray(parsed.groceries) ? parsed.groceries : starterGroceries,
        prefs: parsed.prefs ?? { store: 'Trader Joe’s', weeklyBudget: 85 },
        mealPlan: parsed.mealPlan ?? {},
        purchases: Array.isArray(parsed.purchases) ? parsed.purchases : [],
        foodUses: Array.isArray(parsed.foodUses) ? parsed.foodUses : [],
        mealsMade: Array.isArray(parsed.mealsMade) ? parsed.mealsMade : [],
        overbuyAvoided: Array.isArray(parsed.overbuyAvoided) ? parsed.overbuyAvoided : [],
        cheaperSwaps: Array.isArray(parsed.cheaperSwaps) ? parsed.cheaperSwaps : [],
        savingsGoals: Array.isArray(parsed.savingsGoals) ? parsed.savingsGoals : [],
        hiddenStarterMealIds: Array.isArray(parsed.hiddenStarterMealIds) ? parsed.hiddenStarterMealIds : [],
        demoSession: parsed.demoSession ?? null,
        celebrations: Array.isArray(parsed.celebrations) ? parsed.celebrations : [],
        bestNoWasteStreak: typeof parsed.bestNoWasteStreak === 'number' ? parsed.bestNoWasteStreak : 0,
        priceHistory: Array.isArray(parsed.priceHistory) ? parsed.priceHistory : [],
        receiptNames: Array.isArray(parsed.receiptNames) ? parsed.receiptNames : [],
      };
    }
  } catch { /* use the calm starter shelf if storage is unavailable */ }
  return {
    pantry: initialPantry,
    meals: initialMeals,
    groceries: starterGroceries,
    prefs: { store: 'Trader Joe’s', weeklyBudget: 85 },
    mealPlan: {},
    purchases: [],
    foodUses: [],
    mealsMade: [],
    overbuyAvoided: [],
    cheaperSwaps: [],
    savingsGoals: [],
    hiddenStarterMealIds: [],
    demoSession: null,
    celebrations: [],
    bestNoWasteStreak: 0,
    priceHistory: [],
  };
}

function emptyAppData(): AppData {
  return {
    pantry: [],
    meals: starterMeals,
    groceries: starterGroceries.map(item => ({ ...item, selected: false, checked: false })),
    prefs: { store: 'Trader Joe’s', weeklyBudget: 85 },
    mealPlan: {},
    purchases: [],
    foodUses: [],
    mealsMade: [],
    overbuyAvoided: [],
    cheaperSwaps: [],
    savingsGoals: [],
    hiddenStarterMealIds: [],
    demoSession: null,
    celebrations: [],
    bestNoWasteStreak: 0,
    priceHistory: [],
  };
}

function createDemoWeekData(current: AppData = emptyAppData()): AppData {
  const today = localDateKey();
  const datePlus = (days: number) => addDays(today, days);
  const pantry: PantryItem[] = [
    { id: 'demo-spinach', name: 'Baby spinach', category: 'Produce', quantity: '½ bag', iconKey: 'leaf', addedAt: today, freshUntil: datePlus(1), freshnessEstimateSource: 'estimated', isHalfUsed: true, remainingFraction: 0.5, estimatedCost: 3, isDemo: true },
    { id: 'demo-tomatoes', name: 'Cherry tomatoes', category: 'Produce', quantity: '1 pint', iconKey: 'tomato', addedAt: today, freshUntil: datePlus(3), freshnessEstimateSource: 'estimated', estimatedCost: 4, isDemo: true },
    { id: 'demo-chickpeas', name: 'Chickpeas', category: 'Pantry', quantity: '2 cans', iconKey: 'bean', addedAt: today, freshUntil: null, freshnessEstimateSource: 'estimated', estimatedCost: 3, isDemo: true },
    { id: 'demo-leftover-soup', name: 'Lentil soup', category: 'Other', quantity: '1 container', iconKey: 'soup', addedAt: today, freshUntil: datePlus(1), freshnessEstimateSource: 'estimated', estimatedCost: 2.5, isLeftover: true, isDemo: true },
    { id: 'demo-lemon', name: 'Lemons', category: 'Produce', quantity: '2', iconKey: 'lemon', addedAt: today, freshUntil: datePlus(5), freshnessEstimateSource: 'estimated', estimatedCost: 2, isDemo: true },
  ];
  const sampleGroceries = starterGroceries
    .filter(item => ['Greek yogurt', 'Pasta', 'Broccoli', 'Eggs', 'Rice', 'Carrots'].includes(item.name))
    .map((item, index) => ({ ...item, id: `demo-${item.id}-${index}`, selected: true, checked: false, isDemo: true }));
  const dinner: MealMadeEvent = {
    id: 'demo-meal-made', mealId: 'starter-lemon-lentil-soup', name: 'Lemon Lentil Soup', category: 'soup',
    ingredients: ['Lentils', 'Carrots', 'Spinach', 'Lemon'], prepMinutes: 35, planDate: today, madeAt: today, isDemo: true,
  };
  const purchasedItems: PurchasedItem[] = sampleGroceries.slice(0, 3).map(item => ({
    id: `demo-purchased-${item.id}`, iconKey: iconKeyFor(item.name),
    name: item.name, category: item.category, quantity: '1', estimatedPrice: item.priceEstimate,
    store: item.store || current.prefs.store,
  }));
  return {
    ...current,
    pantry: [...current.pantry, ...pantry],
    groceries: [...current.groceries, ...sampleGroceries],
    meals: current.meals.length ? current.meals : starterMeals,
    purchases: [...current.purchases, {
      id: 'demo-purchase-week', purchasedAt: today, items: purchasedItems, estimatedTotal: 28, actualTotal: 28,
      weeklyBudget: current.prefs.weeklyBudget || 85, source: 'receipt', isDemo: true,
    }],
    foodUses: [...current.foodUses, {
      id: 'demo-rescued-spinach', pantryItemId: 'demo-used-spinach', name: 'Spinach', category: 'Produce',
      quantity: '1 handful', usedAt: today, freshUntil: today, freshnessAtUse: 'before', disposition: 'used',
      estimatedCost: 2, isDemo: true,
    }],
    mealsMade: [...current.mealsMade, dinner],
    demoSession: { id: `demo-${today}`, startedAt: new Date().toISOString() },
  };
}

type NewCelebration = Pick<CelebrationEvent, 'key' | 'kind' | 'scale' | 'message'>;
const MAX_CELEBRATIONS = 60;
const CELEBRATION_SHOW_DAYS = 14;

/** Adds celebrations that haven't happened yet. Returns the same object when nothing is new. */
function withCelebrations(current: AppData, events: NewCelebration[]): AppData {
  const known = new Set(current.celebrations.map(event => event.key));
  const fresh: CelebrationEvent[] = [];
  for (const event of events) {
    if (known.has(event.key)) continue;
    known.add(event.key);
    fresh.push({ ...event, occurredAt: new Date().toISOString(), seenBy: [] });
  }
  if (!fresh.length) return current;
  return { ...current, celebrations: [...current.celebrations, ...fresh].slice(-MAX_CELEBRATIONS) };
}

function removeDemoData(current: AppData): AppData {
  const real = <T extends { isDemo?: boolean }>(items: T[]) => items.filter(item => !item.isDemo);
  return {
    ...current,
    pantry: real(current.pantry),
    groceries: real(current.groceries),
    purchases: real(current.purchases),
    foodUses: real(current.foodUses),
    mealsMade: real(current.mealsMade),
    overbuyAvoided: real(current.overbuyAvoided),
    cheaperSwaps: real(current.cheaperSwaps),
    demoSession: null,
  };
}

function normalizeStoredData(value: unknown): AppData | null {
  return normalizeHouseholdData(value) as AppData | null;
}

function readStoredData(key: string): AppData | null {
  try {
    const raw = localStorage.getItem(key);
    return raw ? normalizeStoredData(JSON.parse(raw)) : null;
  } catch {
    return null;
  }
}

function readDeviceDataFor(userId: string): AppData | null {
  try {
    const scoped = readStoredData(`${STORAGE}:${userId}`);
    if (scoped) return scoped;
    const ownerId = localStorage.getItem(LEGACY_OWNER_STORAGE);
    if (ownerId && ownerId !== userId) return null;
    return readStoredData(STORAGE);
  } catch {
    return null;
  }
}

type LocalSyncStatus = { householdId: string; revision: number; dirty: boolean };

function readLocalSyncStatus(userId: string): LocalSyncStatus | null {
  try {
    const raw = localStorage.getItem(`${LOCAL_SYNC_STORAGE}:${userId}`);
    if (!raw) return null;
    const value = JSON.parse(raw) as Partial<LocalSyncStatus>;
    if (typeof value.householdId !== 'string' || typeof value.revision !== 'number' || typeof value.dirty !== 'boolean') return null;
    return { householdId: value.householdId, revision: value.revision, dirty: value.dirty };
  } catch {
    return null;
  }
}

function hasImportableData(data: AppData | null): data is AppData {
  return !!data && (
    data.pantry.length > 0 ||
    data.meals.length > 0 ||
    data.groceries.length > 0 ||
    Object.keys(data.mealPlan).length > 0 ||
    data.purchases.length > 0 ||
    data.foodUses.length > 0
  );
}

function localImportCounts(data: AppData): LocalImportCounts {
  return {
    pantryItems: data.pantry.length,
    savedRecipes: data.meals.length,
    plannedDinners: Object.keys(data.mealPlan).length,
    shoppingItems: data.groceries.length,
    foodUseEvents: data.foodUses.length,
  };
}

function apiErrorDetails(error: unknown): { message: string; status?: number } {
  if (!error || typeof error !== 'object') return { message: 'Something went wrong. Please try again.' };
  const candidate = error as { message?: unknown; status?: unknown; data?: { error?: unknown } };
  return {
    message: typeof candidate.data?.error === 'string'
      ? candidate.data.error
      : typeof candidate.message === 'string'
        ? candidate.message
        : 'Something went wrong. Please try again.',
    status: typeof candidate.status === 'number' ? candidate.status : undefined,
  };
}

type HouseholdBarProps = {
  household: HouseholdSummary;
  user: AuthUser;
  inviteUrl: string;
  inviteExpiresAt: string;
  inviteError: string;
  /** What happened to an emailed invite, e.g. "Sent to …". */
  inviteNotice: string;
  invitePending: boolean;
  copiedInvite: boolean;
  syncError: string;
  syncConflict: boolean;
  onCreateInvite: (email?: string) => void;
  onCopyInvite: () => void;
  onRetrySync: () => void;
  onReloadShared: () => void;
  onMergeLocalChanges: () => void;
  onSignOut: () => void;
  celebrationsOn: boolean;
  onToggleCelebrations: (on: boolean) => void;
};

function HouseholdBar({
  household,
  user,
  inviteUrl,
  inviteExpiresAt,
  inviteError,
  inviteNotice,
  invitePending,
  copiedInvite,
  syncError,
  syncConflict,
  onCreateInvite,
  onCopyInvite,
  onRetrySync,
  onReloadShared,
  onMergeLocalChanges,
  onSignOut,
  celebrationsOn,
  onToggleCelebrations,
}: HouseholdBarProps) {
  const displayName = [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email || 'Your account';
  const [inviteOpen, setInviteOpen] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const emailLooksRight = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail.trim());
  return <section className="mb-5 rounded-[20px] border border-secondary bg-card px-4 py-3" data-testid="section-household-account">
    <div className="flex flex-col gap-3 sm:flex-row sm:items-center">
      <div className="min-w-0 flex-1">
        <p className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.16em] text-success"><UsersRound size={13}/>{household.name} · {household.memberCount} {household.memberCount===1?'member':'members'}</p>
        <p className="mt-1 truncate text-[11px] text-muted-foreground">Signed in as {displayName}. Your kitchen syncs across household phones.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <button onClick={() => setInviteOpen(open => !open)} aria-expanded={inviteOpen} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full bg-primary px-3.5 text-[11px] font-semibold text-foreground transition hover:-translate-y-0.5" data-testid="button-create-household-invite"><Plus size={14}/>Invite someone</button>
        <button onClick={onSignOut} className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-border bg-card/80 px-3.5 text-[11px] font-semibold text-foreground hover:bg-primary" data-testid="button-household-sign-out"><LogOut size={13}/>Sign out</button>
        <Link href="/account" className="inline-flex h-9 items-center justify-center gap-1.5 rounded-full border border-border bg-card/80 px-3.5 text-[11px] font-semibold text-foreground hover:bg-primary" data-testid="link-household-account"><UserRound size={13}/>Account</Link>
      </div>
    </div>
    {inviteOpen && <form onSubmit={event => { event.preventDefault(); if (emailLooksRight) onCreateInvite(inviteEmail.trim()); }} className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto_auto]" data-testid="form-household-invite">
      <label className="min-w-0"><span className="text-[10px] font-bold text-foreground">Their email</span><input type="email" inputMode="email" autoComplete="off" value={inviteEmail} onChange={event => setInviteEmail(event.target.value)} placeholder="partner@example.com" className="field mt-1 h-9" data-testid="input-household-invite-email"/></label>
      <button type="submit" disabled={invitePending || !emailLooksRight} className="inline-flex h-9 items-center justify-center gap-1.5 self-end rounded-full bg-primary px-3.5 text-[11px] font-semibold text-foreground disabled:opacity-55" data-testid="button-email-household-invite"><Mail size={13}/>{invitePending ? 'Sending…' : 'Email the invite'}</button>
      <button type="button" onClick={() => onCreateInvite()} disabled={invitePending} className="inline-flex h-9 items-center justify-center gap-1.5 self-end rounded-full border border-border bg-card px-3.5 text-[11px] font-semibold text-muted-foreground disabled:opacity-55" data-testid="button-link-household-invite"><Link2 size={13}/>Just a link</button>
    </form>}
    {inviteNotice && <p role="status" className="mt-2 text-[11px] font-semibold text-success" data-testid="status-household-invite-email">{inviteNotice}</p>}
    {inviteUrl && <div className="mt-3 grid gap-2 sm:grid-cols-[minmax(0,1fr)_auto]">
      <div className="min-w-0"><label htmlFor="household-invite-link" className="text-[10px] font-bold text-foreground">Single-use invite · expires {new Date(inviteExpiresAt).toLocaleDateString()}</label><input id="household-invite-link" value={inviteUrl} readOnly className="field mt-1 h-9" data-testid="input-household-invite-link"/></div>
      <button onClick={onCopyInvite} className="inline-flex h-9 items-center justify-center gap-1.5 self-end rounded-full border border-border bg-card px-3.5 text-[11px] font-semibold text-muted-foreground hover:bg-sunset-sun-soft" data-testid="button-copy-household-invite"><Copy size={13}/>{copiedInvite?'Copied':'Copy link'}</button>
    </div>}
    {inviteError && <p role="alert" className="mt-2 text-[11px] font-semibold text-destructive" data-testid="status-household-invite-error">{inviteError}</p>}
    <label className="mt-3 flex min-h-10 cursor-pointer items-center justify-between gap-3 border-t border-border/60 pt-3 text-[11px] text-sunset-denim">
      <span><span className="font-bold">Celebrations</span><span className="ml-1.5 text-muted-foreground">Confetti and buzzes for wins on this phone</span></span>
      <input type="checkbox" role="switch" checked={celebrationsOn} onChange={event => onToggleCelebrations(event.target.checked)} className="h-5 w-9 cursor-pointer accent-[#D87163]" data-testid="switch-celebrations"/>
    </label>
    {syncError && <div className="mt-3 rounded-2xl border border-border bg-card px-3.5 py-3" data-testid="status-household-sync">
      <p role={syncConflict?'alert':'status'} className="text-[11px] leading-relaxed text-warning">{syncError}</p>
      <div className="mt-2 flex flex-wrap gap-2">
        {syncConflict ? <>
          <button onClick={onMergeLocalChanges} className="rounded-full bg-primary px-3 py-1.5 text-[10px] font-bold text-primary-foreground" data-testid="button-merge-household-changes">Merge my changes</button>
          <button onClick={onReloadShared} className="rounded-full border border-border bg-card px-3 py-1.5 text-[10px] font-bold text-warning" data-testid="button-reload-shared-household">Use latest shared version</button>
        </> : <button onClick={onRetrySync} className="rounded-full border border-border bg-card px-3 py-1.5 text-[10px] font-bold text-warning" data-testid="button-retry-household-sync">Retry sync</button>}
      </div>
    </div>}
  </section>;
}

function AppShell({ children, ...householdBarProps }: { children: ReactNode } & HouseholdBarProps) {
  const { household } = householdBarProps;
  const [path] = useLocation();
  // A new screen starts at its top, not wherever the last one was scrolled to.
  useEffect(() => { window.scrollTo(0, 0); }, [path]);
  const primaryNav = [
    { href: '/', label: 'Home', icon: <Home size={18} /> },
    { href: '/together', label: 'Swipe', icon: <Heart size={18} /> },
    { href: '/pantry', label: 'Pantry', icon: <ShoppingBasket size={18} /> },
    { href: '/meals', label: 'Meals', icon: <ChefHat size={18} /> },
    { href: '/friends', label: 'Friends', icon: <UsersRound size={18} /> },
  ];
  const secondaryNav = [
    { href: '/shop', label: 'Grocery list', icon: <ShoppingCart size={17} /> },
    { href: '/spending', label: 'Spending', icon: <ReceiptText size={17} /> },
    { href: '/recap', label: 'Your recap', icon: <Sparkles size={17} /> },
  ];
  const activeDestination = path === '/account' ? null : path === '/together' ? 'swipe' : path === '/pantry' ? 'pantry' : path === '/meals' ? 'meals' : path === '/friends' ? 'friends' : 'home';
  return <div className="min-h-[100dvh] text-foreground">
    <div className="grain" />
    <aside className="fixed inset-y-0 left-0 z-20 hidden w-[248px] flex-col bg-sidebar px-5 py-7 text-sidebar-foreground md:flex">
      <Link href="/" className="mb-10 flex items-center gap-3 px-2" data-testid="link-brand">
        <span className="grid h-10 w-10 place-items-center rounded-[15px] bg-sidebar-primary text-sidebar-primary-foreground"><ShoppingBasket size={22} /></span>
        <span><span className="serif block text-[22px] leading-none">Cartucopia</span><span className="mt-1 block text-[10px] uppercase tracking-[.2em] opacity-60">your little kitchen helper</span></span>
      </Link>
      <div className="mb-3 px-3 text-[10px] font-bold uppercase tracking-[.18em] opacity-45">Your kitchen</div>
      <nav className="space-y-1">
        {primaryNav.map(item => <Link key={item.href} href={item.href} data-testid={`link-nav-${item.label.toLowerCase()}`} className={`flex items-center gap-3 rounded-xl px-3 py-3 text-[14px] transition-colors ${path === item.href ? 'bg-sidebar-accent text-sidebar-primary' : 'text-sidebar-foreground/75 hover:bg-sidebar-accent hover:text-sidebar-foreground'}`}>{item.icon}{item.label}{path === item.href && <span className="ml-auto h-1.5 w-1.5 rounded-full bg-sidebar-primary" />}</Link>)}
      </nav>
      <div className="mb-3 mt-7 px-3 text-[10px] font-bold uppercase tracking-[.18em] opacity-45">More</div>
      <nav className="space-y-1">
        {secondaryNav.map(item => <Link key={item.href} href={item.href} data-testid={`link-nav-${item.label.toLowerCase().replaceAll(' ', '-')}`} className={`flex items-center gap-3 rounded-xl px-3 py-2.5 text-[13px] transition-colors ${path === item.href ? 'bg-sidebar-accent text-sidebar-primary' : 'text-sidebar-foreground/65 hover:bg-sidebar-accent hover:text-sidebar-foreground'}`}>{item.icon}{item.label}</Link>)}
      </nav>
      <div className="mt-auto rounded-2xl border border-sidebar-border bg-sidebar-accent/70 p-4">
        <div className="mb-3 flex h-9 w-9 items-center justify-center rounded-xl bg-sidebar-primary/15 text-sidebar-primary"><Heart size={17} /></div>
        <p className="serif text-[18px]">Shop the fridge first.</p>
        <p className="mt-1 text-xs leading-relaxed text-sidebar-foreground/60">Keep good food moving, and make the grocery run count.</p>
      </div>
       <div className="mt-5 px-2 text-[11px] text-sidebar-foreground/40">Your household kitchen syncs across phones.</div>
    </aside>
    <main className="min-h-[100dvh] px-4 pb-[calc(92px+env(safe-area-inset-bottom))] pt-[max(14px,env(safe-area-inset-top))] md:ml-[248px] md:px-10 md:pb-12 md:pt-10 lg:px-14">
      <div className="mx-auto w-full max-w-[1120px] page-enter">
        <div className="hidden md:block"><HouseholdBar {...householdBarProps}/></div>
        <details className="mb-4 rounded-[18px] border border-border bg-card/90 px-4 py-3 md:hidden" data-testid="details-mobile-household">
          <summary className="cursor-pointer list-none text-[11px] font-semibold text-sunset-ocean">{household.name} · {household.memberCount} {household.memberCount===1?'member':'members'} <span className="float-right text-sunset-denim">Household</span></summary>
          <div className="pt-3"><HouseholdBar {...householdBarProps}/></div>
        </details>
        {children}
      </div>
    </main>
    <MobileBottomTabs activeDestination={activeDestination} className="md:hidden"/>
  </div>;
}

function HouseholdLevelCard({ progress, celebrating, onCelebrationEnd }: {
  progress: HouseholdLevelProgress;
  celebrating: boolean;
  onCelebrationEnd: () => void;
}) {
  const [showCelebration, setShowCelebration] = useState(false);
  useEffect(() => {
    if (!celebrating) return;
    setShowCelebration(true);
    const timer = window.setTimeout(() => {
      setShowCelebration(false);
      onCelebrationEnd();
    }, 2200);
    return () => window.clearTimeout(timer);
  }, [celebrating, onCelebrationEnd]);

  return <section
    aria-labelledby="household-level-title"
    data-testid="card-household-level"
    className={`celebrate soft-shadow relative mb-6 overflow-hidden rounded-[26px] border border-secondary bg-warning-soft p-5 sm:p-6 ${showCelebration ? 'is-celebrating' : ''}`}
  >
    <div className="pointer-events-none absolute -right-8 -top-12 h-44 w-44 rounded-full border-[22px] border-secondary/35" aria-hidden="true" />
    <div className="relative grid gap-5 md:grid-cols-[minmax(0,1fr)_minmax(260px,.85fr)] md:items-center">
      <div className="flex items-start gap-4">
        <span className="grid h-14 w-14 shrink-0 place-items-center rounded-[19px] bg-primary text-primary-foreground shadow-sm" aria-hidden="true">
          {progress.badge === 'sprout' ? <Leaf size={25}/> : progress.badge === 'basket' ? <ShoppingBasket size={25}/> : progress.badge === 'leftovers' ? <Soup size={25}/> : progress.badge === 'budget' ? <CircleDollarSign size={25}/> : progress.badge === 'fridge' ? <Home size={25}/> : progress.badge === 'harvest' ? <Wheat size={25}/> : <Sparkles size={25}/>}
        </span>
        <div className="min-w-0">
          <p className="text-[10px] font-extrabold uppercase tracking-[.18em] text-success">Your household level</p>
          <h2 id="household-level-title" className="serif mt-1 text-[25px] leading-tight text-foreground" data-testid="text-household-level-name">
            Level {progress.level} · {progress.levelName}
          </h2>
          <p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">
            Every thoughtful kitchen choice counts. No perfect weeks required.
          </p>
          {showCelebration && <p role="status" aria-live="polite" className="mt-2 inline-flex items-center gap-1.5 rounded-full border border-success bg-success-soft px-3 py-1.5 text-[11px] font-bold text-success" data-testid="status-household-level-up"><Sparkles size={13}/> You reached a new household level!</p>}
        </div>
      </div>
      <div>
        <div className="flex items-baseline justify-between gap-3">
          <p className="text-sm font-bold text-foreground" data-testid="text-household-level-points">{progress.totalPoints} points</p>
          <p className="text-[11px] font-semibold text-success" data-testid="text-household-level-next">
            {progress.pointsToNextLevel > 0 ? `${progress.pointsToNextLevel} to level ${progress.level + 1}` : 'Level complete'}
          </p>
        </div>
        <div
          className="mt-2 h-3 overflow-hidden rounded-full bg-secondary/65"
          role="progressbar"
          aria-label={`Progress to level ${progress.level + 1}`}
          aria-valuemin={0}
          aria-valuemax={100}
          aria-valuenow={progress.progressPercent}
          data-testid="progress-household-level"
        >
          <div className="h-full rounded-full bg-sunset-coral transition-[width] duration-500" style={{ width: `${progress.progressPercent}%` }} />
        </div>
        <p className="mt-3 text-[10px] leading-relaxed text-muted-foreground" data-testid="text-household-level-how-to">
          Earn points by keeping to budget, avoiding overbuys, using food before it fades, having no-waste weeks, and putting leftovers to work.
        </p>
        <div className="mt-2 flex flex-wrap gap-x-3 gap-y-1 text-[9px] font-semibold text-foreground" aria-label="Ways to earn household points">
          <span>Budget weeks</span><span>Savings</span><span>Food used</span><span>No-waste weeks</span><span>Leftovers</span>
        </div>
      </div>
    </div>
  </section>;
}

function SavingsHomePage({ data, setData, levelProgress, levelCelebrating, onLevelCelebrationEnd, onRemoveDemo }: {
  data: AppData;
  setData: (d: AppData) => void;
  levelProgress: HouseholdLevelProgress;
  levelCelebrating: boolean;
  onLevelCelebrationEnd: () => void;
  onRemoveDemo: () => void;
}) {
  const [period, setPeriod] = useState<SavingsPeriod>('week');
  const savingsInput = { purchases: data.purchases, foodUses: data.foodUses, cheaperSwaps: data.cheaperSwaps };
  const realSummary = calculateSavingsBreakdown(savingsInput, period);
  const demoSummary = data.demoSession
    ? calculateSavingsBreakdown({
      purchases: data.purchases.filter(event => event.isDemo).map(event => ({ ...event, isDemo: false })),
      foodUses: data.foodUses.filter(event => event.isDemo).map(event => ({ ...event, isDemo: false })),
      cheaperSwaps: data.cheaperSwaps.filter(event => event.isDemo).map(event => ({ ...event, isDemo: false })),
    }, period)
    : undefined;
  const summary = data.demoSession && demoSummary ? demoSummary : realSummary;
  const freshnessCount = data.pantry.filter(item => isFoodItem(item) && ['soon', 'past'].includes(freshnessFor(item).status)).length;
  const [shareOpen, setShareOpen] = useState(false);
  const activeGoal = data.savingsGoals.find(goal => goal.isActive) ?? null;
  const recapInput: RecapCardInput = useMemo(() => ({ purchases: data.purchases, foodUses: data.foodUses, cheaperSwaps: data.cheaperSwaps, mealsMade: data.mealsMade, overbuyAvoided: data.overbuyAvoided }), [data.purchases, data.foodUses, data.cheaperSwaps, data.mealsMade, data.overbuyAvoided]);
  const recapGoal = useMemo(() => activeGoal ? { goal: activeGoal, progress: savingsGoalProgress(activeGoal, savingsInput) } : null, [activeGoal, data.purchases, data.foodUses, data.cheaperSwaps]);
  return <div>
    <div className="mb-5 flex items-center justify-between gap-3">
      <div><p className="text-[10px] font-bold uppercase tracking-[.15em] text-sunset-ocean">Cartucopia · your household</p><p className="mt-1 text-[12px] text-muted-foreground">Little choices at home, more room in the budget.</p></div>
      <Link href="/spending" aria-label="View grocery spending" className="grid h-11 w-11 shrink-0 place-items-center rounded-full bg-sunset-sun/50 text-sunset-denim hover:bg-sunset-sun"><ReceiptText size={19}/></Link>
    </div>
    <section className="mb-6 grid grid-cols-2 gap-3 sm:grid-cols-4" aria-label="Kitchen shortcuts">
      <Link href="/together?deck=dinners" className="bouncy rounded-[21px] border border-sunset-salmon/40 bg-sunset-salmon/15 p-4" data-testid="link-home-swipe">
        <Heart size={18} className="text-sunset-coral"/><p className="mt-3 text-sm font-extrabold text-sunset-denim">Pick dinners</p><p className="mt-1 text-[10px] leading-relaxed text-sunset-ocean">Find meals for this week.</p>
      </Link>
      <Link href="/pantry" className="bouncy rounded-[21px] border border-sunset-sun/70 bg-sunset-sun/25 p-4" data-testid="link-home-pantry">
        <ShoppingBasket size={18} className="text-sunset-denim"/><p className="mt-3 text-sm font-extrabold text-sunset-denim">Check the fridge</p><p className="mt-1 text-[10px] leading-relaxed text-sunset-ocean">{freshnessCount ? `${freshnessCount} ${freshnessCount===1?'item needs':'items need'} a nudge.` : `${data.pantry.length} things logged.`}</p>
      </Link>
      <Link href="/shop" className="bouncy rounded-[21px] border border-sunset-coral/35 bg-sunset-coral/10 p-4" data-testid="link-home-groceries">
        <ShoppingCart size={18} className="text-sunset-coral"/><p className="mt-3 text-sm font-extrabold text-sunset-denim">Grocery list</p><p className="mt-1 text-[10px] leading-relaxed text-sunset-ocean">Shop what the plan needs.</p>
      </Link>
      <Link href="/recap" className="bouncy rounded-[21px] border border-sunset-ocean/20 bg-sunset-ocean/10 p-4" data-testid="link-home-recap">
        <Sparkles size={18} className="text-sunset-ocean"/><p className="mt-3 text-sm font-extrabold text-sunset-denim">See your recap</p><p className="mt-1 text-[10px] leading-relaxed text-sunset-ocean">A week of small wins.</p>
      </Link>
    </section>
    <HouseholdLevelCard progress={levelProgress} celebrating={levelCelebrating} onCelebrationEnd={onLevelCelebrationEnd}/>
    <SavingsHomeHero summary={summary} period={period} onPeriodChange={setPeriod} demoAmount={demoSummary?.totalSaved} isDemo={Boolean(data.demoSession)}/>
    <SavingsGoalsPanel goals={data.savingsGoals} progressFor={goal => savingsGoalProgress(goal, savingsInput)} onChange={savingsGoals => setData({ ...data, savingsGoals })}/>
    <button type="button" onClick={() => setShareOpen(true)} className="mb-6 flex w-full items-center justify-between gap-3 rounded-[22px] bg-sunset-denim px-5 py-4 text-left text-[#FFF8EE] transition hover:-translate-y-0.5" data-testid="button-open-recap-card">
      <span><span className="block text-[10px] font-extrabold uppercase tracking-[.16em] text-sunset-sun">Share a recap</span><span className="mt-1 block text-sm font-bold">Make a story-sized card for this week or month</span></span>
      <Sparkles size={20} className="shrink-0 text-sunset-sun"/>
    </button>
    {shareOpen && <RecapShareSheet input={recapInput} goal={recapGoal} onClose={() => setShareOpen(false)}/>}
    {data.demoSession && <section className="flex flex-col gap-3 rounded-[20px] border border-sunset-salmon/40 bg-white/75 p-4 sm:flex-row sm:items-center sm:justify-between" data-testid="panel-demo-week">
      <div><p className="text-sm font-extrabold text-sunset-denim">You’re looking at a demo week.</p><p className="mt-1 text-[11px] leading-relaxed text-sunset-ocean">Sample groceries and activity stay out of your real savings and level totals.</p></div>
      <button type="button" onClick={onRemoveDemo} className="min-h-10 rounded-full border border-sunset-coral/40 px-4 text-xs font-bold text-sunset-denim hover:bg-sunset-coral/10" data-testid="button-remove-demo">Remove demo data</button>
    </section>}
  </div>;
}

function PantryPage({ data, setData, onTryDemo, onScanReceipt }: {
  data: AppData;
  setData: (d: AppData) => void;
  onTryDemo: () => void;
  onScanReceipt: () => void;
}) {
  const [receiptNudge, setReceiptNudge] = useState(false);
  const [listImportOpen, setListImportOpen] = useState(false);
  const scan = useScanPantryPhoto();
  const tonight = useSuggestMeals();
  const fileRef = useRef<HTMLInputElement>(null);
  const [detected, setDetected] = useState<{ name: string; category: string; quantity: string; confidence: number }[]>([]);
  const [itemForm, setItemForm] = useState<PantryItem | null>(null);
  const [itemOpen, setItemOpen] = useState(false);
  const [freshnessItem, setFreshnessItem] = useState<PantryItem | null>(null);
  const [freshnessOpen, setFreshnessOpen] = useState(false);
  const [freshnessAddedAt, setFreshnessAddedAt] = useState('');
  const [freshnessUntil, setFreshnessUntil] = useState('');
  const [name, setName] = useState(''); const [quantity, setQuantity] = useState('1'); const [category, setCategory] = useState<Category>('Produce');
  const [estimatedCost, setEstimatedCost] = useState('');
  const [leftoverOpen, setLeftoverOpen] = useState(false);
  const [leftoverName, setLeftoverName] = useState('');
  const [leftoverQuantity, setLeftoverQuantity] = useState('1 container');
  const [leftoverUseBy, setLeftoverUseBy] = useState('');
  const [leftoverCost, setLeftoverCost] = useState('');
  const [tossItem, setTossItem] = useState<PantryItem | null>(null);
  const [tossCost, setTossCost] = useState('');
  const [tossCount, setTossCount] = useState(1);
  // "Used it" on something counted (3 avocados) asks how many first.
  const [usingItem, setUsingItem] = useState<PantryItem | null>(null);
  const [filter, setFilter] = useState('All'); const [search, setSearch] = useState('');
  const [scanError, setScanError] = useState('');
  // 'shelves': a photo of the fridge or cupboard, so what's found was already at home and its age is unknown.
  const [scanScene, setScanScene] = useState<'haul' | 'shelves'>('haul');
  const [detectedScene, setDetectedScene] = useState<'haul' | 'shelves'>('haul');
  const [tonightMeals, setTonightMeals] = useState<Meal[]>([]);
  const [tonightError, setTonightError] = useState('');
  const freshnessDateInvalid=Boolean(freshnessAddedAt&&freshnessUntil&&freshnessUntil<freshnessAddedAt);
  const useSoonItems = data.pantry
    .map(item => ({ item, freshness: freshnessFor(item) }))
    .filter(({ item, freshness }) => isFoodItem(item) && (freshness.status === 'soon' || freshness.status === 'past' || item.isLeftover || item.isHalfUsed))
    .sort((a, b) => (a.freshness.daysRemaining ?? 5) - (b.freshness.daysRemaining ?? 5));
  const suggestTonight = () => {
    setTonightError('');
    setTonightMeals([]);
    const focusItems = useSoonItems.map(({ item }) => item);
    const focusNames = focusItems.map(item => item.name);
    tonight.mutate({ data: {
      pantryItems: focusNames,
       dietaryNotes: `Build each idea around at least one of these groceries: ${focusNames.slice(0, 6).join(', ')}. Prioritize half-used items, leftovers, and food near its freshness reminder. Use only these groceries plus basic seasonings.`,
    } }, {
      onSuccess: results => {
        const matchesFocus = (ingredients: string[]) => ingredients.filter(ingredient =>
          focusNames.some(name => ingredientsMatch(ingredient, name)),
        ).length;
        const ranked = [...results].sort((a, b) => matchesFocus(b.ingredients) - matchesFocus(a.ingredients));
        const relevant = ranked.filter(meal => matchesFocus(meal.ingredients) > 0);
        if (relevant.length === 0) {
          setTonightError('Those ideas missed the groceries we want to use. Try once more for a closer fit.');
          return;
        }
        setTonightMeals(relevant.slice(0, 2).map((meal, i) => ({ id: `tonight-${i}-${meal.name}`, name: meal.name, category: meal.category, description: meal.summary, ingredients: meal.ingredients, prepMinutes: meal.prepMinutes })));
      },
      onError: () => setTonightError('That idea got away from us. Give it another try in a moment.'),
    });
  };
  const categories: Category[] = ['Produce', 'Dairy', 'Pantry', 'Protein', 'Bakery', 'Household', 'Other'];
  const grouped = categories.map(c => ({ name: c, items: data.pantry.filter(x => x.category === c && (filter === 'All' || filter === c) && x.name.toLowerCase().includes(search.toLowerCase())) })).filter(g => g.items.length);
  const onPhoto = async (file?: File, scene: 'haul' | 'shelves' = 'haul') => {
    if (!file) return;
    setScanError('');
    const allowed = ['image/jpeg', 'image/png', 'image/webp'];
    if (!allowed.includes(file.type)) { setScanError('Choose a JPG, PNG, or WebP photo.'); return; }
    try {
      const bitmap = await createImageBitmap(file);
      const scale = Math.min(1, 1600 / bitmap.width, 1600 / bitmap.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.round(bitmap.width * scale);
      canvas.height = Math.round(bitmap.height * scale);
      canvas.getContext('2d')?.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      const photo = await new Promise<Blob>((resolve, reject) => canvas.toBlob(
        blob => blob ? resolve(blob) : reject(new Error('Could not compress photo')),
        'image/jpeg',
        0.82,
      ));
      if (photo.size > 3_300_000) {
        setScanError('That photo is still a little too large. Try taking it from farther away.');
        return;
      }
      const reader = new FileReader();
      reader.onload = () => {
        const imageData = String(reader.result).split(',')[1] ?? '';
        scan.mutate({ data: { imageData, mimeType: 'image/jpeg', scene } }, {
          onSuccess: results => { setDetectedScene(scene); if (!results.length) setScanError(scene === 'shelves' ? 'We couldn’t make out any food in that photo. Try with the door wide open and the light on.' : 'We couldn’t spot any groceries in that photo. Try a brighter, closer picture.'); setDetected(results.map(item => ({ name: item.name, category: item.category, quantity: item.quantity, confidence: item.confidence }))); },
          onError: () => setScanError('We couldn’t read that photo just now. Try another one, or add items by hand.')
        });
      };
      reader.onerror = () => setScanError('That photo could not be opened. Please try again.');
      reader.readAsDataURL(photo);
    } catch {
      setScanError('That photo could not be prepared. Please try another one.');
    }
  };
  const addDetected = (item: typeof detected[number]) => {
    const next: PantryItem = {
      id: crypto.randomUUID(),
      name: item.name,
      category: categoryGuess(item.name),
      quantity: item.quantity || '1',
      iconKey: iconKeyFor(item.name),
      ...(detectedScene === 'shelves' ? {} : initialFreshness({ name: item.name, category: categoryGuess(item.name) })),
    };
    setData({ ...data, pantry: [...data.pantry, next] });
    setDetected(detected.filter(x => x !== item));
    if (detectedScene === 'haul') setReceiptNudge(true);
  };
  const openAdd = () => { setItemForm(null); setItemOpen(true); setName(''); setQuantity('1'); setCategory('Produce'); setEstimatedCost(''); };
  const saveItem = () => {
    if (!name.trim()) return;
    const parsedCost = estimatedCost.trim() === '' ? undefined : Number(estimatedCost);
    if (parsedCost !== undefined && (!Number.isFinite(parsedCost) || parsedCost < 0)) return;
    const itemBase: PantryItem = {
      id: itemForm?.id ?? crypto.randomUUID(),
      name: name.trim(),
      quantity: quantity.trim() || '1',
      category,
      iconKey: iconKeyFor(name),
      estimatedCost: parsedCost,
      isLeftover: itemForm?.isLeftover,
      isHalfUsed: itemForm?.isHalfUsed,
      remainingFraction: itemForm?.remainingFraction,
    };
    const freshness = itemForm
      ? itemForm.isLeftover
        ? { addedAt: itemForm.addedAt, freshUntil: itemForm.freshUntil, freshnessEstimateSource: itemForm.freshnessEstimateSource }
        : itemForm.addedAt
          ? itemForm.freshnessEstimateSource === 'manual' && itemForm.freshUntil
            ? { addedAt: itemForm.addedAt, freshUntil: itemForm.freshUntil, freshnessEstimateSource: 'manual' as FreshnessEstimateSource }
            : initialFreshness(itemBase, itemForm.addedAt)
          : {}
      : initialFreshness(itemBase);
    const item: PantryItem = { ...itemBase, ...freshness };
    setData({ ...data, pantry: itemForm ? data.pantry.map(x => x.id === item.id ? item : x) : [...data.pantry, item] });
    setItemForm(null); setItemOpen(false); setName('');
  };
  const openLeftover = () => {
    setLeftoverName('');
    setLeftoverQuantity('1 container');
    setLeftoverUseBy('');
    setLeftoverCost('');
    setLeftoverOpen(true);
  };
  const saveLeftover = () => {
    const itemName = leftoverName.trim();
    if (!itemName) return;
    const cost = leftoverCost.trim() === '' ? undefined : Number(leftoverCost);
    if (cost !== undefined && (!Number.isFinite(cost) || cost < 0)) return;
    const today = localDateKey();
    const useBy = leftoverUseBy || addDays(today, 3);
    const leftover: PantryItem = {
      id: crypto.randomUUID(),
      name: itemName,
      category: 'Other',
      quantity: leftoverQuantity.trim() || '1 container',
      iconKey: iconKeyFor(itemName),
      addedAt: today,
      freshUntil: useBy,
      freshnessEstimateSource: leftoverUseBy ? 'manual' : 'estimated',
      estimatedCost: cost,
      remainingFraction: 1,
      isLeftover: true,
    };
    setData({ ...data, pantry: [...data.pantry, leftover] });
    setLeftoverOpen(false);
  };
  const openFreshness = (item: PantryItem) => {
    setFreshnessItem(item);
    setFreshnessAddedAt(item.addedAt ?? '');
    setFreshnessUntil(item.freshUntil ?? '');
    setFreshnessOpen(true);
  };
  const saveFreshness = () => {
    if (!freshnessItem) return;
    const fields = updateFreshness(freshnessItem, freshnessAddedAt, freshnessUntil);
    setData({ ...data, pantry: data.pantry.map(item => item.id === freshnessItem.id ? { ...item, ...fields } : item) });
    setFreshnessOpen(false);
    setFreshnessItem(null);
  };
  const markUsed = (item: PantryItem) => {
    if (pantryCount(item.quantity)) { setUsingItem(item); return; }
    recordUsed(item, Infinity);
  };
  const recordUsed = (item: PantryItem, howMany: number) => {
    const { taken, left } = takeSome(item, howMany);
    setData({
      ...data,
      pantry: left ? data.pantry.map(entry => entry.id === item.id ? left : entry) : data.pantry.filter(entry => entry.id !== item.id),
      groceries: left ? data.groceries : rememberProduct(data, item),
      foodUses: [...data.foodUses, createFoodUseEvent(taken)],
    });
    setUsingItem(null);
  };
  const toggleHalfUsed = (item: PantryItem) => {
    const halfUsed = !item.isHalfUsed;
    setData({
      ...data,
      pantry: data.pantry.map(entry => entry.id === item.id
        ? { ...entry, isHalfUsed: halfUsed, remainingFraction: halfUsed ? 0.5 : 1 }
        : entry),
    });
  };
  const openToss = (item: PantryItem) => {
    setTossItem(item);
    const count = pantryCount(item.quantity)?.count ?? 1;
    setTossCount(count);
    const remainingValue = item.estimatedCost === undefined ? '' : (item.estimatedCost * (item.remainingFraction ?? 1)).toFixed(2);
    setTossCost(remainingValue);
  };
  const chooseTossCount = (howMany: number) => {
    if (!tossItem) return;
    setTossCount(howMany);
    const count = pantryCount(tossItem.quantity)?.count ?? 1;
    if (tossItem.estimatedCost !== undefined) setTossCost((tossItem.estimatedCost * (tossItem.remainingFraction ?? 1) * howMany / count).toFixed(2));
  };
  const confirmToss = () => {
    if (!tossItem) return;
    const value = tossCost.trim() === '' ? undefined : Number(tossCost);
    if (value !== undefined && (!Number.isFinite(value) || value < 0)) return;
    const { taken, left } = takeSome(tossItem, tossCount);
    const eventItem = { ...taken, estimatedCost: value, remainingFraction: 1 };
    setData({
      ...data,
      pantry: left ? data.pantry.map(item => item.id === tossItem.id ? left : item) : data.pantry.filter(item => item.id !== tossItem.id),
      groceries: left ? data.groceries : rememberProduct(data, tossItem),
      foodUses: [...data.foodUses, createFoodUseEvent(eventItem, new Date(), 'tossed')],
    });
    setTossItem(null);
  };
  return <div>
    <div className="mb-6 flex flex-col justify-between gap-4 md:mb-8 md:flex-row md:items-end">
      <div><h1 className="serif text-[39px] leading-[1.08] tracking-[-.04em] md:text-[52px]">A little less<br className="md:hidden" /> wondering.</h1><p className="mt-3 max-w-lg text-[14px] leading-relaxed text-muted-foreground">Your pantry, all in one happy place. Snap what you brought home or give your shelves a quick tidy.</p></div>
      <div className="flex flex-wrap gap-2">{data.pantry.length===0&&<button onClick={onTryDemo} data-testid="button-pantry-demo-week" className="flex h-12 items-center justify-center gap-2 rounded-full border border-sunset-coral/45 bg-sunset-coral/10 px-4 text-xs font-bold text-sunset-denim transition hover:-translate-y-0.5"><Sparkles size={15}/> Try a demo week</button>}<button onClick={openAdd} data-testid="button-add-pantry-item" className="flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground transition hover:-translate-y-0.5"><Plus size={17} /> Add an item</button><button onClick={openLeftover} data-testid="button-add-leftover" className="flex h-12 items-center justify-center gap-2 rounded-full border border-border bg-sunset-sun-soft px-5 text-sm font-semibold text-muted-foreground transition hover:-translate-y-0.5"><Plus size={16} /> Add leftovers</button></div>
    </div>
    <section className="relative mb-9 overflow-hidden rounded-[25px] bg-sunset-sun-soft p-5 md:p-7">
      <div className="absolute -right-3 -top-8 h-40 w-40 rounded-full border-[24px] border-secondary/70 md:right-[20%] md:h-56 md:w-56" />
      <div className="relative flex flex-col gap-5 sm:flex-row sm:items-center">
        <div className="grid h-[62px] w-[62px] shrink-0 place-items-center rounded-[20px] bg-card/80 text-primary"><Camera size={27} strokeWidth={1.7} /></div>
        <div className="flex-1"><p className="serif text-[22px]">Just got back from the market?</p><p className="mt-1 text-[13px] text-muted-foreground">One quick photo, and we’ll help sort your groceries into the pantry. Starting out? Open the fridge or a cupboard and snap what’s already there.</p>{scanError && <p role="alert" className="mt-2 text-xs font-medium text-destructive">{scanError}</p>}</div>
        <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="hidden" onChange={e => { void onPhoto(e.target.files?.[0], scanScene); e.currentTarget.value = ''; }} data-testid="input-pantry-photo" />
        <button disabled={scan.isPending} onClick={() => { setScanScene('haul'); fileRef.current?.click(); }} data-testid="button-scan-pantry" className="bouncy flex h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60">{scan.isPending && scanScene === 'haul' ? <><span className="h-4 w-4 animate-pulse rounded-full bg-secondary" /> Looking closely…</> : <><Upload size={16} /> Snap a photo</>}</button>
        <button type="button" disabled={scan.isPending} onClick={() => { setScanScene('shelves'); fileRef.current?.click(); }} data-testid="button-scan-fridge" className="flex h-11 shrink-0 items-center justify-center gap-2 rounded-full border border-primary/30 bg-card px-5 text-sm font-semibold text-primary hover:bg-card/70 disabled:opacity-60">{scan.isPending && scanScene === 'shelves' ? <><span className="h-4 w-4 animate-pulse rounded-full bg-secondary" /> Peeking inside…</> : <><Refrigerator size={16} /> Scan your fridge</>}</button>
        <button type="button" onClick={onScanReceipt} data-testid="button-pantry-scan-receipt" className="flex h-11 shrink-0 items-center justify-center gap-2 rounded-full border border-primary/30 bg-card px-5 text-sm font-semibold text-primary hover:bg-card/70"><ReceiptText size={16} /> Scan a receipt</button>
        <button type="button" onClick={() => setListImportOpen(true)} data-testid="button-pantry-paste-list" className="flex h-11 shrink-0 items-center justify-center gap-2 rounded-full border border-primary/30 bg-card px-5 text-sm font-semibold text-primary hover:bg-card/70"><ClipboardList size={16} /> Paste a list</button>
      </div>
    </section>
    {listImportOpen && <ListImportFlow initialTarget="pantry" groceries={data.groceries} pantry={data.pantry} onClose={() => setListImportOpen(false)} stores={householdStores(data.prefs)} onSave={(target, rows, store, neededNow) => { setData(applyListImport(data, target, rows, store, neededNow)); setListImportOpen(false); }} />}
    <StoreLists data={data} setData={setData}/>
    <section className="mb-8 grid gap-4 md:grid-cols-[1.05fr_.95fr]">
      <div className="rounded-[25px] border border-primary/45 bg-primary/10 p-5 md:p-6">
          <div className="mb-4 flex items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-primary">A little nudge for tonight</p><h2 className="serif mt-1 text-[25px]">Use what’s in the fridge.</h2><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{useSoonItems.length ? `Try using up ${useSoonItems.slice(0, 3).map(({item})=>item.name).join(', ')}.` : 'Mark something to use soon, or add a leftover, to get an idea.'}</p></div><span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-card/80 text-primary"><Sparkles size={21}/></span></div>
          <button onClick={suggestTonight} disabled={tonight.isPending || useSoonItems.length === 0} className="bouncy rounded-full bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground disabled:opacity-50" data-testid="button-tonight-suggestion">{tonight.isPending ? 'Finding an idea…' : 'Find tonight’s idea'}</button>
        {tonightError && <p role="alert" className="mt-3 text-xs font-semibold text-destructive">{tonightError}</p>}
         {tonight.isPending && <div role="status" className="mt-4 space-y-2"><div className="h-3 w-2/3 animate-pulse rounded-full bg-card/80"/><div className="h-3 w-4/5 animate-pulse rounded-full bg-card/60"/></div>}
         {tonightMeals.length > 0 && <div className="mt-4 space-y-2">{tonightMeals.slice(0, 2).map(meal => <article key={meal.id} className="rounded-2xl bg-card/80 p-3" data-testid={`card-tonight-${meal.id}`}><div className="flex items-start justify-between gap-2"><h3 className="serif text-lg">{meal.name}</h3><span className="whitespace-nowrap text-[10px] font-semibold text-muted-foreground">{meal.prepMinutes} min</span></div><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{meal.description}</p><p className="mt-2 text-[10px] font-semibold text-success">Uses: {meal.ingredients.filter(ingredient => useSoonItems.some(({item}) => { const a=ingredient.toLocaleLowerCase(); const b=item.name.toLocaleLowerCase(); return a.includes(b)||b.includes(a); })).join(', ')}</p></article>)}</div>}
      </div>
      <div className="rounded-[25px] border border-success/25 bg-success-soft p-5 md:p-6">
        <p className="text-[10px] font-bold uppercase tracking-[.16em] text-success">Use-soon notes</p><h2 className="serif mt-1 text-[25px]">Give the fresh bits a turn.</h2>
       {useSoonItems.length > 0 ? <div className="mt-4 space-y-2">
          {useSoonItems.slice(0, 4).map(({ item, freshness }) => <div key={item.id} className="flex items-center gap-3 rounded-2xl bg-card/75 px-3 py-2.5" data-testid={`freshness-item-${item.id}`}>
            <span className="grid h-9 w-9 place-items-center rounded-xl bg-success-soft text-success">{iconFor(item.iconKey, 18)}</span>
            <div className="min-w-0 flex-1"><p className="[overflow-wrap:anywhere] text-sm font-semibold">{item.name}</p><p className="text-[10px] text-muted-foreground">{item.isLeftover?'Leftover':item.isHalfUsed?'Half-used':freshness.status === 'past' ? 'Past its estimate' : freshness.daysRemaining === 0 ? 'Use today' : `About ${freshness.daysRemaining} days left`}</p></div>
            <span className="rounded-full bg-success-soft px-2 py-1 text-[9px] font-semibold text-success">{item.freshnessEstimateSource === 'manual' ? 'your date' : 'estimate'}</span>
         </div>)}
         <p className="pt-1 text-[10px] leading-relaxed text-muted-foreground">Freshness dates are approximate reminders, not food-safety advice.</p>
        </div> : <div className="mt-4 rounded-2xl border border-dashed border-success bg-card/55 px-4 py-5">
          <p className="text-sm font-semibold text-success">Nothing needs a nudge today.</p>
         <p className="mt-1 text-xs leading-relaxed text-muted-foreground">Add or update a freshness date on a pantry item to get a gentle reminder.</p>
       </div>}
      </div>
    </section>
    {detected.length > 0 && <section className="mb-8 rounded-3xl border border-accent/40 bg-card p-5 soft-shadow">
      <div className="mb-4 flex items-start justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-primary">{detectedScene==='shelves'?'Already at home':'A fresh little haul'}</p><h2 className="serif mt-1 text-2xl">Does this look right?</h2><p className="mt-1 text-sm text-muted-foreground">{detectedScene==='shelves'?'Review what we spotted, then add it to your pantry. You can set freshness dates afterwards.':'Review what we spotted, then tuck it into your pantry.'}</p></div><button aria-label="Dismiss scan results" onClick={() => setDetected([])} className="rounded-full p-2 hover:bg-muted"><X size={18}/></button></div>
      <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">{detected.map((d,i)=><div key={`${d.name}-${i}`} className="flex items-center gap-3 rounded-2xl bg-background p-3"><div className="grid h-10 w-10 place-items-center rounded-xl bg-secondary/70 text-primary">{iconFor(iconKeyFor(d.name))}</div><div className="min-w-0 flex-1"><p className="[overflow-wrap:anywhere] text-sm font-semibold">{d.name}</p><p className="text-xs text-muted-foreground">{d.quantity || '1'} · {Math.round(d.confidence*100)}% sure</p></div><button onClick={()=>addDetected(d)} aria-label={`Add ${d.name}`} className="grid h-8 w-8 place-items-center rounded-full bg-primary text-primary-foreground"><Plus size={16}/></button></div>)}</div>
       <button onClick={()=>{const additions=detected.map(d=>{const itemCategory=categoryGuess(d.name);return {id:crypto.randomUUID(),name:d.name,category:itemCategory,quantity:d.quantity||'1',iconKey:iconKeyFor(d.name),...(detectedScene==='shelves'?{}:initialFreshness({name:d.name,category:itemCategory}))};});setData({...data,pantry:[...data.pantry,...additions]});setDetected([]);if(detectedScene==='haul')setReceiptNudge(true);}} className="mt-4 text-sm font-semibold text-primary underline decoration-primary/30 underline-offset-4">Add all {detected.length} items</button>
    </section>}
    {receiptNudge && detected.length === 0 && <section className="mb-8 flex items-center gap-3 rounded-[22px] border border-sunset-sun/70 bg-sunset-sun-soft px-4 py-3.5" data-testid="nudge-receipt-after-scan">
      <span className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-card text-sunset-ocean"><ReceiptText size={19}/></span>
      <p className="flex-1 text-[13px] font-semibold leading-snug">Got your receipt? <span className="font-normal text-muted-foreground">Snap it for exact savings.</span></p>
      <button type="button" onClick={() => { setReceiptNudge(false); onScanReceipt(); }} className="shrink-0 rounded-full bg-sunset-ocean px-3.5 py-2 text-xs font-bold text-white" data-testid="button-nudge-scan-receipt">Snap it</button>
      <button type="button" onClick={() => setReceiptNudge(false)} aria-label="Not now" className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-card" data-testid="button-dismiss-receipt-nudge"><X size={15}/></button>
    </section>}
    <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
      <div><h2 className="serif text-[28px]">On your shelves</h2></div>
      <label className="flex h-10 items-center gap-2 rounded-full border border-border bg-card px-3 text-muted-foreground"><Search size={15}/><input value={search} onChange={e=>setSearch(e.target.value)} placeholder="Find something…" className="w-36 bg-transparent text-xs outline-none placeholder:text-muted-foreground/70" data-testid="input-search-pantry"/></label>
    </div>
    <div className="mb-5"><QuickAdd store="" listName="your pantry" placeholder="Add to the pantry: 6 eggs, spinach…" onAdd={text=>{const rows=pantryRowsFrom(text,data.pantry);if(!rows.length)return [];setData(applyListImport(data,'pantry',rows));return rows.map(row=>row.name);}} testId="quick-add-pantry"/></div>
    <div className="scroll-hide mb-5 flex gap-2 overflow-x-auto pb-1">{['All',...categories].map(c=><button key={c} onClick={()=>setFilter(c)} data-testid={`filter-pantry-${c.toLowerCase()}`} className={`whitespace-nowrap rounded-full px-4 py-2 text-xs font-semibold transition ${filter===c?'bg-primary text-primary-foreground':'bg-card text-muted-foreground hover:bg-secondary'}`}>{c}</button>)}</div>
      {grouped.length ? <div className="space-y-7">{grouped.map(group=><section key={group.name} data-testid={`group-pantry-${group.name.toLowerCase()}`}><div className="mb-3 flex items-center gap-3"><h3 className="text-[11px] font-bold uppercase tracking-[.17em] text-muted-foreground">{group.name}</h3><span className="h-px flex-1 bg-border/70"/><span className="text-[11px] text-muted-foreground">{group.items.length}</span></div><div className="grid grid-cols-2 gap-3 sm:grid-cols-3 lg:grid-cols-4">{group.items.map((item,index)=>{const freshness=freshnessFor(item);const food=isFoodItem(item);return <article key={item.id} data-testid={`card-pantry-${item.id}`} className={`group relative rounded-[20px] border border-border/70 bg-card p-4 transition duration-200 hover:-translate-y-1 hover:border-primary/30 ${index%4===0?'bg-sunset-sun-soft':index%4===1?'bg-success-soft':index%4===2?'bg-sunset-coral-soft':'bg-card'}`}><div className="mb-4 flex items-start justify-between"><span className="grid h-11 w-11 place-items-center rounded-[15px] bg-card/80 text-primary">{iconFor(item.iconKey,23)}</span><div className="flex gap-1"><button aria-label={`Edit ${item.name}`} onClick={()=>{setItemForm(item);setItemOpen(true);setName(item.name);setQuantity(item.quantity);setCategory(item.category);setEstimatedCost(item.estimatedCost===undefined?'':String(item.estimatedCost));}} className="grid h-7 w-7 place-items-center rounded-full bg-card text-muted-foreground hover:text-primary"><Pencil size={13}/></button>{!food&&<button aria-label={`Remove ${item.name}`} onClick={()=>setData({...data,pantry:data.pantry.filter(x=>x.id!==item.id)})} className="grid h-7 w-7 place-items-center rounded-full bg-card text-muted-foreground hover:text-destructive"><Trash2 size={13}/></button>}</div></div><p className="[overflow-wrap:anywhere] font-semibold leading-snug">{item.name}</p><p className="mt-1 text-xs text-muted-foreground">{item.quantity}{item.paidPrice!==undefined&&<span className="ml-1.5 inline-flex items-center gap-0.5 rounded-full bg-sunset-success-soft px-1.5 py-0.5 align-middle text-[9px] font-bold text-sunset-ocean" title="Price from your receipt" data-testid={`badge-real-price-${item.id}`}><Check size={9}/>${item.paidPrice.toFixed(2)} real price</span>}</p><div className="mt-3 flex flex-wrap items-center gap-1.5">{food?<><span className={`rounded-full px-2 py-1 text-[9px] font-semibold ${freshness.status==='past'?'bg-error-soft text-destructive':freshness.status==='soon'?'bg-warning-soft text-warning':'bg-card/75 text-muted-foreground'}`}>{item.isLeftover?'Leftover':item.isHalfUsed?'Half-used':freshness.status==='unknown'?'Age unknown':freshness.status==='past'?'Past estimate':freshness.status==='soon'?`Use in ${freshness.daysRemaining}d`:'Freshness noted'}</span><button onClick={()=>openFreshness(item)} className="rounded-full bg-card/75 px-2 py-1 text-[9px] font-semibold text-primary hover:bg-muted" data-testid={`button-freshness-${item.id}`}>{freshness.status==='unknown'?'Set date':'Edit date'}</button><button onClick={()=>markUsed(item)} className="rounded-full bg-success-soft px-2 py-1 text-[9px] font-semibold text-success hover:bg-success/15" data-testid={`button-used-${item.id}`}>Used it</button><button onClick={()=>openToss(item)} className="rounded-full bg-error-soft px-2 py-1 text-[9px] font-semibold text-destructive hover:bg-error-soft/70" data-testid={`button-tossed-${item.id}`}>Tossed it</button>{!item.isLeftover&&<button onClick={()=>toggleHalfUsed(item)} className="rounded-full bg-warning-soft px-2 py-1 text-[9px] font-semibold text-warning hover:bg-warning-soft/70" data-testid={`button-half-used-${item.id}`}>{item.isHalfUsed?'Undo half-used':'Half-used'}</button>}</>:<span className="rounded-full bg-card/75 px-2 py-1 text-[9px] font-semibold text-muted-foreground">{item.category==='Household'?'Household item':'No freshness tracking'}</span>}</div></article>})}</div></section>)}</div> : <div className="rounded-3xl border border-dashed border-border bg-card/70 px-6 py-12 text-center"><div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-secondary text-primary"><ShoppingBasket size={22}/></div><h3 className="serif text-xl">Nothing on this shelf yet</h3><p className="mt-1 text-sm text-muted-foreground">Try another filter, or add your first pantry item.</p><button onClick={openAdd} className="mt-4 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Add an item</button></div>}
      {itemOpen && <Modal title={itemForm?'Tidy up an item':'Add to your pantry'} onClose={()=>{setItemForm(null);setItemOpen(false);setName('');}}><div className="space-y-4"><Field label="What’s it called?"><input autoFocus value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Crisp green apples" className="field" data-testid="input-item-name"/></Field><div className="grid grid-cols-2 gap-3"><Field label="How much?"><input value={quantity} onChange={e=>setQuantity(e.target.value)} placeholder="1 bunch" className="field" data-testid="input-item-quantity"/></Field><Field label="Shelf"><select value={category} onChange={e=>setCategory(e.target.value as Category)} className="field">{categories.map(c=><option key={c}>{c}</option>)}</select></Field></div><Field label="Estimated value (optional)"><input type="number" min="0" step="0.01" value={estimatedCost} onChange={event=>setEstimatedCost(event.target.value)} placeholder="Helps estimate rescued or wasted food" className="field" data-testid="input-pantry-estimated-cost"/></Field><p className="text-[10px] leading-relaxed text-muted-foreground">A rough item value makes waste and savings totals more useful. It’s okay to leave it blank.</p><button onClick={saveItem} data-testid="button-save-pantry-item" className="w-full rounded-full bg-primary py-3 font-semibold text-primary-foreground">{itemForm?'Save changes':'Add to pantry'}</button>{itemForm&&<button type="button" onClick={()=>{const removed=itemForm;setData({...data,pantry:data.pantry.filter(x=>x.id!==removed.id)});setItemForm(null);setItemOpen(false);setName('');}} data-testid="button-remove-pantry-item" className="flex w-full items-center justify-center gap-2 rounded-full border border-border py-3 text-sm font-semibold text-muted-foreground hover:border-destructive/40 hover:text-destructive"><Trash2 size={15}/>Remove from the pantry</button>}{itemForm&&<p className="-mt-2 text-center text-[10px] leading-relaxed text-muted-foreground">Removing doesn’t count as used or tossed. Ate it or binned it? Use those buttons on its card instead.</p>}</div></Modal>}
      {leftoverOpen && <Modal title="Save a leftover" onClose={()=>setLeftoverOpen(false)}><div className="space-y-4"><p className="text-xs leading-relaxed text-muted-foreground">Give the extra portion a name so meal ideas can help you use it up.</p><Field label="What’s left?"><input autoFocus value={leftoverName} onChange={event=>setLeftoverName(event.target.value)} placeholder="e.g. Tuesday’s tomato soup" className="field" data-testid="input-leftover-name"/></Field><Field label="How much is left?"><input value={leftoverQuantity} onChange={event=>setLeftoverQuantity(event.target.value)} placeholder="1 container" className="field" data-testid="input-leftover-quantity"/></Field><Field label="Use-by reminder (optional)"><input type="date" min={localDateKey()} value={leftoverUseBy} onChange={event=>setLeftoverUseBy(event.target.value)} className="field" data-testid="input-leftover-use-by"/></Field><Field label="Estimated remaining value (optional)"><input type="number" min="0" step="0.01" value={leftoverCost} onChange={event=>setLeftoverCost(event.target.value)} placeholder="Helps estimate food waste avoided" className="field" data-testid="input-leftover-cost"/></Field><p className="text-[10px] leading-relaxed text-muted-foreground">{leftoverUseBy?'We’ll use your reminder date.':'If you leave the date blank, we’ll use a gentle three-day reminder.'} Dates are approximate, not food-safety advice.</p><button onClick={saveLeftover} className="w-full rounded-full bg-primary py-3 font-semibold text-primary-foreground" data-testid="button-save-leftover">Add leftover to pantry</button></div></Modal>}
     {freshnessOpen && freshnessItem && <Modal title={`Freshness for ${freshnessItem.name}`} onClose={()=>{setFreshnessOpen(false);setFreshnessItem(null);}}><div className="space-y-4"><p className="text-xs leading-relaxed text-muted-foreground">These are planning reminders only. Use the date on the package and your own judgment for food safety.</p><Field label="When did you bring it home?"><input type="date" value={freshnessAddedAt} onChange={event=>setFreshnessAddedAt(event.target.value)} className="field" data-testid="input-freshness-added"/></Field><Field label="Use-by reminder (optional)"><input type="date" value={freshnessUntil} onChange={event=>setFreshnessUntil(event.target.value)} disabled={!freshnessAddedAt} className="field disabled:opacity-50" data-testid="input-freshness-until"/></Field>{freshnessDateInvalid?<p role="alert" className="text-[11px] font-semibold text-destructive">The reminder date should be the same day or later than the date brought home.</p>:<p className="text-[11px] leading-relaxed text-muted-foreground">{freshnessAddedAt && !freshnessUntil ? 'Leave the second date blank and we’ll make a rough reminder based on the item type.' : 'Choose your own reminder date if you know it.'}</p>}<div className="flex gap-2"><button onClick={()=>{setFreshnessAddedAt('');setFreshnessUntil('');}} className="flex-1 rounded-full border border-border py-3 text-sm font-semibold text-muted-foreground">Clear dates</button><button onClick={saveFreshness} disabled={freshnessDateInvalid} className="flex-1 rounded-full bg-primary py-3 text-sm font-semibold text-primary-foreground disabled:opacity-50" data-testid="button-save-freshness">Save reminder</button></div></div></Modal>}
      {tossItem && <Modal title={`Log ${tossItem.name}`} onClose={()=>setTossItem(null)}><div className="space-y-4"><div className="rounded-2xl bg-warning-soft p-4"><p className="text-sm font-semibold">No judgment. This helps make next week’s plan smarter.</p><p className="mt-1 text-xs text-muted-foreground">We’ll record it as tossed and take it out of the pantry. If you leave the value blank, it still counts as a toss but not in dollar totals.</p></div>{(()=>{const counted=pantryCount(tossItem.quantity);return counted?<CountChoice label="How many were tossed?" count={counted.count} value={tossCount} onChoose={chooseTossCount} testId="toss-count"/>:null;})()}<Field label="Estimated value that was tossed (optional)"><input type="number" min="0" step="0.01" value={tossCost} onChange={event=>setTossCost(event.target.value)} placeholder="Leave blank if you’re not sure" className="field" data-testid="input-toss-estimated-cost"/></Field><button onClick={confirmToss} className="w-full rounded-full bg-primary py-3 font-semibold text-primary-foreground" data-testid="button-confirm-toss">Save this note</button></div></Modal>}
      {usingItem && <Modal title={`Used some ${usingItem.name}?`} onClose={()=>setUsingItem(null)}><div className="space-y-4"><CountChoice label={`How many did you use? You have ${usingItem.quantity}.`} count={pantryCount(usingItem.quantity)?.count ?? 1} onChoose={howMany=>recordUsed(usingItem,howMany)} testId="use-count"/><p className="text-xs text-muted-foreground">The rest stays in the pantry.</p></div></Modal>}
  </div>;
}

function MealsPage({ data, setData }: { data: AppData; setData: (d: AppData) => void }) {
  const shownMeals = visibleMeals(data);
  const suggest = useSuggestMeals();
  const remix = useRemixPlannedMeal();
  const [suggestions, setSuggestions] = useState<Meal[]>([]);
  const [form, setForm] = useState<Meal | null>(null); const [mealOpen,setMealOpen]=useState(false); const [photoImportOpen,setPhotoImportOpen]=useState(false); const [sharedLink]=useState(()=>takeQueryParam('importLink')); const [linkImportOpen,setLinkImportOpen]=useState(()=>sharedLink!==''); const [name,setName]=useState(''); const [description,setDescription]=useState(''); const [category,setCategory]=useState<MealCategory>('entree'); const [prep,setPrep]=useState('20'); const [ingredients,setIngredients]=useState(''); const [instructions,setInstructions]=useState(''); const [photo,setPhoto]=useState<string|undefined>(); const [photoBusy,setPhotoBusy]=useState(false);
  const [selectedMeals, setSelectedMeals] = useState<Record<string, string>>({});
  const [remixSession, setRemixSession] = useState<{ date: string; original: PlannedMeal; candidate: MealRemixSuggestion | null; previousSuggestions: string[] } | null>(null);
  const [remixError, setRemixError] = useState('');
  const monday = new Date();
  monday.setHours(0, 0, 0, 0);
  monday.setDate(monday.getDate() - ((monday.getDay() + 6) % 7));
  const weekDays = Array.from({ length: 7 }, (_, index) => {
    const date = new Date(monday);
    date.setDate(monday.getDate() + index);
    const key = `${date.getFullYear()}-${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
    return { date, key, label: date.toLocaleDateString(undefined, { weekday: 'long' }), shortDate: date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' }) };
  });
  const weekRange = `${weekDays[0].date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${weekDays[6].date.toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  const plan = data.mealPlan ?? {};
  const assignMeal = (date: string) => {
    const saved = shownMeals.find(meal => meal.id === selectedMeals[date]);
    if (!saved) return;
    setData({ ...data, mealPlan: { ...plan, [date]: { ...saved } } });
    if (remixSession?.date === date) {
      setRemixSession(null);
      setRemixError('');
    }
  };
  const removePlannedMeal = (date: string) => {
    const nextPlan = { ...plan };
    delete nextPlan[date];
    setData({ ...data, mealPlan: nextPlan });
    if (remixSession?.date === date) setRemixSession(null);
  };
  const markMealMade = (date: string, meal: PlannedMeal) => {
    if (data.mealsMade.some(event => event.planDate === date && event.mealId === meal.id)) return;
    setData({ ...data, mealsMade: [...data.mealsMade, createMealMadeEvent(meal, date)] });
  };
  const requestRemix = (session: NonNullable<typeof remixSession>, previousSuggestions: string[]) => {
    setRemixError('');
    remix.mutate({
      data: {
        plannedMealName: session.original.name,
        plannedMealCategory: session.original.category,
        plannedIngredients: session.original.ingredients,
        pantryItems: data.pantry.map(item => `${item.name} (${item.quantity})`),
        previousSuggestions: previousSuggestions.slice(-8),
      },
    }, {
      onSuccess: candidate => {
        setRemixSession(current => {
          if (!current || current.date !== session.date) return current;
          const exclusions = [...current.previousSuggestions, candidate.name, `dish format: ${candidate.dishFormat}`].slice(-8);
          return { ...current, candidate, previousSuggestions: exclusions };
        });
      },
      onError: () => setRemixError('We couldn’t find a fresh direction just now. Your planned meal is still right here; try again in a moment.'),
    });
  };
  const openRemix = (date: string, original: PlannedMeal) => {
    const session = { date, original, candidate: null, previousSuggestions: [] as string[] };
    setRemixSession(session);
    requestRemix(session, []);
  };
  const tryAnotherRemix = () => {
    if (!remixSession || remix.isPending) return;
    requestRemix(remixSession, remixSession.previousSuggestions);
  };
  const acceptRemix = () => {
    if (!remixSession?.candidate) return;
    const candidate = remixSession.candidate;
    const replacement: PlannedMeal = {
      id: crypto.randomUUID(),
      name: candidate.name,
      category: candidate.category,
      description: candidate.summary,
      ingredients: candidate.ingredients,
      prepMinutes: candidate.prepMinutes,
      dishFormat: candidate.dishFormat,
      whyDifferent: candidate.whyDifferent,
    };
    setData({ ...data, mealPlan: { ...plan, [remixSession.date]: replacement } });
    setRemixSession(null);
    setRemixError('');
  };
  const sections: {key:MealCategory;label:string}[]=[
    {key:'breakfast',label:'Breakfast'},{key:'entree',label:'Entrees'},{key:'soup',label:'Soup'},{key:'side',label:'Sides'},{key:'snack',label:'Snacks'},
  ];
  const askIdeas = () => suggest.mutate({ data: { pantryItems: data.pantry.map(item=>item.name) } }, {
    onSuccess: results => setSuggestions(results.map((r,i)=>({id:`idea-${Date.now()}-${i}`,name:r.name,category:r.category,description:r.summary,ingredients:r.ingredients,prepMinutes:r.prepMinutes}))),
  });
  const saveMeal = () => {
    if(!name.trim())return;
    const m:Meal={id:form?.id??crypto.randomUUID(),name:name.trim(),category,description:description.trim()||'A favorite from your kitchen.',ingredients:ingredients.split(',').map(x=>x.trim()).filter(Boolean),prepMinutes:Math.max(1,Number(prep)||20),instructions:instructions.split('\n').map(x=>x.trim()).filter(Boolean),...(form?.sharedBy?{sharedBy:form.sharedBy}:{}),...(form?.source?{source:form.source}:{}),...(photo?{imageUrl:photo}:{})};
    setData({...data,meals:form?data.meals.map(x=>x.id===m.id?m:x):[...data.meals,m]});setForm(null);setMealOpen(false);
  };
  const editMeal = (m:Meal) => {setForm(m);setMealOpen(true);setName(m.name);setCategory(m.category);setDescription(m.description);setPrep(String(m.prepMinutes));setIngredients(m.ingredients.join(', '));setInstructions((m.instructions??[]).join('\n'));setPhoto(m.isStarter?undefined:m.imageUrl);};
  const saveImportedRecipe = (recipe: import('@/lib/api/client').RecipePhotoExtraction) => {
    const meal: Meal = {
      id: crypto.randomUUID(),
      name: recipe.title,
      category: recipe.category,
      description: recipe.description.trim() || 'A new recipe from your collection.',
      ingredients: recipe.ingredients,
      prepMinutes: recipe.prepMinutes ?? 20,
      instructions: recipe.instructions,
    };
    setData({ ...data, meals: [...data.meals, meal] });
    setPhotoImportOpen(false);
  };
  const saveLinkedRecipe = (recipe: Omit<Meal, 'id'>) => {
    setData({ ...data, meals: [...data.meals, { ...recipe, id: crypto.randomUUID() }] });
    setLinkImportOpen(false);
  };
  const addIdea = (m:Meal) => {setData({...data,meals:[...data.meals,m]});setSuggestions(suggestions.filter(x=>x.id!==m.id));};
  return <div>
    <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end"><div><h1 className="serif text-[40px] leading-[1.08] tracking-[-.04em] md:text-[52px]">Good things<br className="md:hidden"/> to make.</h1><p className="mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">Save the meals you love, then let your pantry inspire what’s next.</p></div><div className="flex flex-col gap-2 sm:flex-row"><button onClick={()=>setPhotoImportOpen(true)} className="flex h-12 items-center justify-center gap-2 rounded-full border border-border bg-sunset-sun-soft px-5 text-sm font-semibold text-muted-foreground transition hover:-translate-y-0.5" data-testid="button-import-recipe-photo"><Camera size={16}/> Import a recipe photo</button><button onClick={()=>setLinkImportOpen(true)} className="flex h-12 items-center justify-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold text-muted-foreground transition hover:-translate-y-0.5" data-testid="button-import-recipe-link"><Link2 size={16}/> Paste a recipe link</button><button onClick={()=>{setForm(null);setMealOpen(true);setName('');setCategory('entree');setDescription('');setPrep('20');setIngredients('');setInstructions('');setPhoto(undefined);}} className="flex h-12 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground" data-testid="button-add-meal"><Plus size={17}/> Save a meal</button></div></div>
    <section className="mb-8 flex flex-col items-start justify-between gap-4 overflow-hidden rounded-[24px] border border-secondary/80 bg-sunset-sun-soft p-5 sm:flex-row sm:items-center sm:p-6" data-testid="card-dinner-match-prompt">
      <div className="flex items-center gap-4">
        <div aria-hidden="true" className="flex shrink-0 -space-x-3 text-[28px]">
          <span className="grid h-12 w-12 place-items-center rounded-2xl border-2 border-background bg-card">🍝</span>
          <span className="grid h-12 w-12 place-items-center rounded-2xl border-2 border-background bg-secondary/70">🥗</span>
        </div>
        <div>
          <h2 className="serif text-[23px] leading-tight">Stuck on dinner this week?</h2>
          <p className="mt-1 max-w-lg text-sm leading-relaxed text-muted-foreground">Swipe through dinner ideas together. When you both say yes, it’s a match.</p>
        </div>
      </div>
      <Link href="/together" className="bouncy inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground" data-testid="link-play-dinner-match">
        <UsersRound size={16}/> Play dinner match <ArrowRight size={15}/>
      </Link>
    </section>
    <section className="mb-10 overflow-hidden rounded-[28px] border border-border/70 bg-card soft-shadow" data-testid="section-weekly-meal-plan">
      <div className="relative overflow-hidden bg-sunset-sun-soft px-5 py-6 md:px-8">
        <div className="absolute -right-8 -top-14 h-48 w-48 rounded-full border-[26px] border-secondary/70" />
        <div className="relative flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div><p className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.18em] text-success"><CalendarDays size={14}/> THIS WEEK · {weekRange}</p><h2 className="serif text-[31px] leading-tight md:text-[36px]">A week with a little plan.</h2><p className="mt-2 max-w-xl text-[13px] leading-relaxed text-muted-foreground">Drop a saved favorite onto a day. Plans keep their own recipe snapshot, even if your recipe box changes.</p></div>
          <span className="inline-flex w-fit items-center gap-2 rounded-full bg-warning-soft/80 px-3 py-2 text-[11px] font-semibold text-warning"><CheckCircle2 size={14}/>{Object.keys(plan).filter(day => weekDays.some(item => item.key === day)).length} of 7 planned</span>
        </div>
      </div>
      <div className="grid gap-2 p-3 sm:grid-cols-2 sm:p-5 lg:grid-cols-2">
        {weekDays.map((day, index) => {
          const planned = plan[day.key];
          const selectedId = selectedMeals[day.key] ?? '';
          const made = planned ? data.mealsMade.some(event => event.planDate === day.key && event.mealId === planned.id) : false;
          const isToday = day.key === `${new Date().getFullYear()}-${String(new Date().getMonth() + 1).padStart(2, '0')}-${String(new Date().getDate()).padStart(2, '0')}`;
          return <article key={day.key} data-testid={`day-plan-${day.key}`} className={`min-w-0 rounded-[21px] border p-4 transition ${planned ? 'border-primary/20 bg-warning-soft' : 'border-border/70 bg-background/65'} ${index === 6 ? 'sm:col-span-2' : ''}`}>
            <div className="mb-3 flex items-center gap-2"><span className={`grid h-8 w-8 place-items-center rounded-xl ${isToday ? 'bg-primary text-primary-foreground' : 'bg-secondary text-primary'}`}><CalendarDays size={15}/></span><div><p className="text-[13px] font-semibold">{day.label}{isToday && <span className="ml-2 text-[9px] font-bold uppercase tracking-wider text-primary">Today</span>}</p><p className="text-[10px] text-muted-foreground">{day.shortDate}</p></div>{planned && <span className="ml-auto rounded-full bg-success-soft px-2.5 py-1 text-[9px] font-bold uppercase tracking-[.12em] text-success">On the plan</span>}</div>
            {planned ? <div className="rounded-[17px] border border-border/60 bg-card p-3.5">
              <div className="flex items-start justify-between gap-3"><div className="min-w-0"><span className="rounded-full bg-secondary/70 px-2.5 py-1 text-[9px] font-bold uppercase tracking-[.12em] text-primary">{planned.category}</span><h3 className="serif mt-2 text-[20px] leading-tight">{planned.name}</h3><p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{planned.description}</p></div><span className="mt-1 flex shrink-0 items-center gap-1 text-[10px] text-muted-foreground"><Clock3 size={12}/>{planned.prepMinutes}m</span></div>
              {planned.dishFormat && <p className="mt-3 inline-flex items-center gap-1.5 rounded-lg bg-warning-soft px-2.5 py-1.5 text-[10px] font-semibold text-warning"><Sparkles size={12}/>{planned.dishFormat}</p>}
              <div className="mt-3 flex flex-wrap gap-1">{planned.ingredients.slice(0, 4).map(item => <span key={item} className="rounded-full bg-background px-2 py-1 text-[9px] text-muted-foreground">{item}</span>)}</div>
              <div className="mt-4 flex flex-wrap items-center gap-2 border-t border-border/60 pt-3">
                 <button onClick={() => markMealMade(day.key, planned)} disabled={made} className={`inline-flex h-9 items-center gap-2 rounded-full px-3.5 text-[11px] font-semibold transition ${made?'bg-success-soft text-success':'bg-warning-soft text-warning hover:-translate-y-0.5'}`} data-testid={`button-made-${day.key}`}><CheckCircle2 size={14}/>{made ? 'Made it!' : 'We made it'}</button>
                <button onClick={() => openRemix(day.key, planned)} disabled={remix.isPending && remixSession?.date === day.key} className="bouncy inline-flex h-9 items-center gap-2 rounded-full bg-primary px-3.5 text-[11px] font-semibold text-primary-foreground transition hover:bg-primary disabled:opacity-60" data-testid={`button-remix-${day.key}`}><RotateCw size={14}/> Not feeling it</button>
                <label className="sr-only" htmlFor={`replace-${day.key}`}>Choose a saved meal to replace {planned.name}</label>
                <select id={`replace-${day.key}`} value={selectedId} onChange={e=>setSelectedMeals({...selectedMeals,[day.key]:e.target.value})} className="min-w-0 max-w-full flex-1 basis-36 rounded-full border border-border bg-background px-3 py-2 text-[10px] text-muted-foreground" data-testid={`select-plan-meal-${day.key}`}><option value="">Replace with a saved meal…</option>{shownMeals.map(meal=><option key={meal.id} value={meal.id}>{meal.name}</option>)}</select>
                <button onClick={()=>assignMeal(day.key)} disabled={!selectedId} className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary text-primary disabled:cursor-not-allowed disabled:opacity-40" aria-label={`Replace planned meal for ${day.label}`} data-testid={`button-assign-meal-${day.key}`}><Check size={15}/></button>
                <button onClick={()=>removePlannedMeal(day.key)} aria-label={`Remove planned meal for ${day.label}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive" data-testid={`button-remove-plan-${day.key}`}><Trash2 size={14}/></button>
              </div>
              {remixSession?.date === day.key && <div className="mt-3 rounded-[15px] border border-accent/35 bg-warning-soft p-3.5" data-testid={`remix-panel-${day.key}`}>
                <div className="flex items-start justify-between gap-3"><div><p className="text-[9px] font-bold uppercase tracking-[.15em] text-primary">A different kind of dinner</p><h4 className="serif mt-1 text-lg">Same pantry, new angle.</h4></div><button onClick={()=>{setRemixSession(null);setRemixError('');}} aria-label="Close meal remix" className="grid h-7 w-7 place-items-center rounded-full text-muted-foreground hover:bg-muted"><X size={14}/></button></div>
                {remix.isPending && <div role="status" className="mt-3 rounded-xl bg-card px-3 py-4"><div className="mb-2 h-3 w-1/3 animate-pulse rounded-full bg-secondary"/><div className="h-3 w-4/5 animate-pulse rounded-full bg-secondary/70"/><p className="mt-3 text-[10px] text-muted-foreground">Finding a new dish format from what’s in your pantry…</p></div>}
                {remixError && <div role="alert" className="mt-3 rounded-xl bg-destructive/10 px-3 py-2.5 text-[11px] leading-relaxed text-destructive"><p>{remixError}</p><button onClick={()=>requestRemix(remixSession,remixSession.previousSuggestions)} className="mt-2 font-bold underline underline-offset-2" data-testid={`button-retry-remix-${day.key}`}>Try again</button></div>}
                {!remix.isPending && !remixError && !remixSession.candidate && <div className="mt-3 rounded-xl border border-dashed border-border bg-card px-3 py-4 text-[11px] text-muted-foreground">No suggestion came back this time. Your plan is untouched; try again when you’re ready.</div>}
                {remixSession.candidate && <div className="mt-3 rounded-[14px] border border-border/60 bg-card p-3" data-testid={`remix-candidate-${day.key}`}>
                  <div className="flex flex-wrap items-center gap-1.5"><span className="rounded-full bg-secondary px-2 py-1 text-[9px] font-bold uppercase tracking-[.1em] text-primary">{remixSession.candidate.category}</span><span className="inline-flex items-center gap-1 rounded-full bg-warning-soft px-2 py-1 text-[9px] font-semibold text-warning"><Sparkles size={10}/>{remixSession.candidate.dishFormat}</span></div>
                  <h5 className="serif mt-2 text-[20px] leading-tight">{remixSession.candidate.name}</h5><p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">{remixSession.candidate.summary}</p>
                  <p className="mt-2 border-l-2 border-accent pl-2 text-[10px] leading-relaxed text-muted-foreground">{remixSession.candidate.whyDifferent}</p>
                  <div className="mt-2 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] text-muted-foreground"><span className="inline-flex items-center gap-1"><Clock3 size={11}/>{remixSession.candidate.prepMinutes} min</span><span>{remixSession.candidate.ingredients.join(' · ')}</span></div>
                  <div className="mt-3 flex gap-2"><button disabled={remix.isPending} onClick={tryAnotherRemix} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full border border-border px-3 py-2 text-[10px] font-semibold text-muted-foreground hover:bg-muted disabled:opacity-50" data-testid={`button-another-remix-${day.key}`}><RotateCw size={12}/>Try another</button><button disabled={remix.isPending} onClick={acceptRemix} className="inline-flex flex-1 items-center justify-center gap-1.5 rounded-full bg-primary px-3 py-2 text-[10px] font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-50" data-testid={`button-accept-remix-${day.key}`}><Check size={13}/>Use this meal</button></div>
                </div>}
              </div>}
             </div> : <div className="flex flex-col gap-3 rounded-[17px] border border-dashed border-border/80 bg-background/50 p-3.5">
              <p className="flex-1 text-[11px] leading-relaxed text-muted-foreground">A clear spot for something you already love.</p>
              <div className="flex gap-2"><label className="sr-only" htmlFor={`plan-${day.key}`}>Choose a saved meal for {day.label}</label><select id={`plan-${day.key}`} value={selectedId} onChange={e=>setSelectedMeals({...selectedMeals,[day.key]:e.target.value})} className="min-w-0 flex-1 rounded-full border border-border bg-card px-3 py-2.5 text-[10px] text-muted-foreground sm:w-[190px]" data-testid={`select-plan-meal-${day.key}`}><option value="">Choose saved meal…</option>{shownMeals.map(meal=><option key={meal.id} value={meal.id}>{meal.name}</option>)}</select><button onClick={()=>assignMeal(day.key)} disabled={!selectedId} className="inline-flex shrink-0 items-center gap-1.5 rounded-full bg-primary px-3.5 py-2.5 text-[10px] font-semibold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-40" data-testid={`button-assign-meal-${day.key}`}><Plus size={13}/> Plan it</button></div>
            </div>}
          </article>;
        })}
      </div>
      {shownMeals.length === 0 && <div className="mx-5 mb-5 rounded-2xl bg-warning-soft px-4 py-3 text-[11px] leading-relaxed text-warning md:mx-8">Your recipe box is empty for now. Save a meal below, and it’ll be ready to place on any day.</div>}
    </section>
    <section className="mb-9 rounded-[25px] bg-sunset-sun-soft p-5 md:flex md:items-center md:gap-6 md:p-7"><div className="mb-4 grid h-[60px] w-[60px] place-items-center rounded-[20px] bg-card/80 text-primary md:mb-0"><Sparkles size={25}/></div><div className="flex-1"><p className="serif text-[22px]">What’s good with what you’ve got?</p><p className="mt-1 max-w-xl text-[13px] text-muted-foreground">We’ll dream up a few meal ideas from the things already on your shelves.</p></div><button disabled={suggest.isPending||data.pantry.length===0} onClick={askIdeas} data-testid="button-suggest-meals" className="bouncy mt-4 flex h-11 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-55 md:mt-0 md:w-auto">{suggest.isPending?<span className="animate-pulse">Finding a little inspiration…</span>:<><Sparkles size={16}/> Find meal ideas</>}</button></section>
    {suggest.isError&&<p role="alert" className="mb-5 rounded-xl bg-destructive/10 px-4 py-3 text-sm text-destructive">Couldn’t find ideas just now. Give it another try.</p>}
    {suggestions.length>0&&<section className="mb-9"><div className="mb-3 flex items-end justify-between"><div><p className="text-[10px] font-bold uppercase tracking-[.18em] text-primary">A few pantry-made ideas</p><h2 className="serif mt-1 text-2xl">Fresh inspiration</h2></div><button onClick={()=>setSuggestions([])} className="text-xs text-muted-foreground underline underline-offset-4">Dismiss</button></div><div className="grid gap-3 md:grid-cols-2">{suggestions.map(m=><MealCard key={m.id} meal={m} suggested onAdd={()=>addIdea(m)} />)}</div></section>}
     {data.hiddenStarterMealIds.length>0&&<div className="mb-5 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-sunset-sun/20 px-4 py-3 text-[11px] text-sunset-denim" data-testid="status-hidden-starters"><span>{data.hiddenStarterMealIds.length} starter {data.hiddenStarterMealIds.length===1?'dinner is':'dinners are'} hidden.</span><button onClick={()=>setData({...data,hiddenStarterMealIds:[]})} className="min-h-9 rounded-full border border-border bg-card px-3 font-bold" data-testid="button-show-starters">Show them again</button></div>}
     <div className="space-y-8">{sections.map((section,si)=>{const meals=shownMeals.filter(m=>m.category===section.key);return <section key={section.key}><div className="mb-3 flex items-center gap-3"><MealCategoryArt category={section.key}/><h2 className="serif text-[22px] leading-none">{section.label}</h2><span className="ml-auto rounded-full bg-muted px-2.5 py-1 text-[10px] font-semibold text-muted-foreground">{meals.length}</span></div>{meals.length?<div className={`grid gap-3 ${si%2===0?'md:grid-cols-2':''}`}>{meals.map(meal=>meal.isStarter?<MealCard key={meal.id} meal={meal} onHide={()=>setData({...data,hiddenStarterMealIds:[...new Set([...data.hiddenStarterMealIds,meal.id])]})}/>:<MealCard key={meal.id} meal={meal} onEdit={()=>editMeal(meal)} onDelete={()=>setData({...data,meals:data.meals.filter(m=>m.id!==meal.id)})}/>)}</div>:<div className="rounded-2xl border border-dashed border-border/80 px-5 py-4 text-xs text-muted-foreground">No {section.label.toLowerCase()} saved yet. A good one will find its way here.</div>}</section>})}</div>
    {mealOpen && <Modal title={form?'Edit your meal':'Save a meal'} onClose={()=>{setForm(null);setMealOpen(false);}}><div className="space-y-4"><Field label="Meal name"><input autoFocus value={name} onChange={e=>setName(e.target.value)} placeholder="e.g. Lemon-y chickpea bowls" className="field" data-testid="input-meal-name"/></Field><Field label="A little description"><textarea value={description} onChange={e=>setDescription(e.target.value)} placeholder="What makes it lovely?" className="field min-h-[78px] resize-none" data-testid="input-meal-description"/></Field><div className="grid grid-cols-2 gap-3"><Field label="Course"><select value={category} onChange={e=>setCategory(e.target.value as MealCategory)} className="field">{sections.map(s=><option key={s.key} value={s.key}>{s.label}</option>)}</select></Field><Field label="Prep time (min)"><input type="number" min="1" value={prep} onChange={e=>setPrep(e.target.value)} className="field" data-testid="input-meal-prep"/></Field></div><Field label="Ingredients, separated by commas"><input value={ingredients} onChange={e=>setIngredients(e.target.value)} placeholder="Chickpeas, lemon, greens" className="field" data-testid="input-meal-ingredients"/></Field><Field label="Directions, one step per line"><textarea value={instructions} onChange={e=>setInstructions(e.target.value)} placeholder={'Warm a pan over medium heat.\nAdd the ingredients and simmer.'} className="field min-h-[110px] resize-y" data-testid="input-meal-instructions"/></Field><MealPhotoField value={photo} onChange={setPhoto} onBusyChange={setPhotoBusy}/><button onClick={saveMeal} disabled={photoBusy} className="w-full rounded-full bg-primary py-3 font-semibold text-primary-foreground disabled:opacity-60" data-testid="button-save-meal">{form?'Save changes':'Save to my meals'}</button></div></Modal>}
    {photoImportOpen && <RecipePhotoImportFlow onClose={()=>setPhotoImportOpen(false)} onSave={saveImportedRecipe}/>}
    {linkImportOpen && <RecipeLinkImportFlow initialUrl={sharedLink} onClose={()=>setLinkImportOpen(false)} onSave={saveLinkedRecipe}/>}
  </div>;
}

function MealPhoto({meal}:{meal:Meal}){
  const [failed,setFailed]=useState(false);
  if(!meal.imageUrl||failed)return <MealCategoryArt category={meal.category} size="cover"/>;
  const src=mealPhotoSrc(meal.imageUrl);
  return <img src={src} alt="" loading="lazy" onError={()=>setFailed(true)} className="aspect-[16/10] w-full rounded-[18px] bg-sunset-sun/30 object-cover" data-testid={`img-meal-${meal.id}`}/>;
}
/**
 * A saved meal as a playing card: the photo and name on the front; tap it and it
 * turns over to the ingredients and directions on the back. Buttons and links on
 * the card keep doing their own thing.
 */
function MealCard({meal,onEdit,onDelete,onAdd,onHide,suggested=false}:{meal:Meal;onEdit?:()=>void;onDelete?:()=>void;onAdd?:()=>void;onHide?:()=>void;suggested?:boolean}){
  const [flipped,setFlippedState]=useState(false);
  // Once the turn finishes, the back is laid flat (no 3D): iPhone scrolls a
  // 3D-turned box a little at a time, so the recipe wouldn't scroll freely.
  const [settled,setSettled]=useState(false);
  const innerRef=useRef<HTMLDivElement>(null);
  useEffect(()=>{
    if(!flipped)return;
    const timer=window.setTimeout(()=>setSettled(true),650);
    return ()=>window.clearTimeout(timer);
  },[flipped]);
  const setFlipped=(next:boolean)=>{
    if(!next&&settled){
      // Put the 3D turn back without animating it, then turn the card over.
      const inner=innerRef.current;
      if(inner)inner.style.transition='none';
      flushSync(()=>setSettled(false));
      void inner?.offsetWidth;
      if(inner)inner.style.transition='';
    }
    setFlippedState(next);
  };
  const hasRecipe=meal.ingredients.length>0||Boolean(meal.instructions?.length);
  const flip=(event:ReactMouseEvent)=>{
    if(!hasRecipe)return;
    if((event.target as HTMLElement).closest('button,a,select,input,textarea,label'))return;
    // Let someone select text on the back without turning the card over.
    if(window.getSelection()?.toString())return;
    setFlipped(!flipped);
  };
  const face=`rounded-[24px] border bg-card p-4 sm:p-5 ${suggested?'border-primary/35':'border-border/70'}`;
  return <article data-testid={`card-meal-${meal.id}`} onClick={flip} className={`flip-card group rounded-[24px] transition ${flipped?'is-flipped':'bouncy hover:-translate-y-0.5'} ${settled?'is-settled':''} ${hasRecipe?'cursor-pointer':''}`}>
    <div ref={innerRef} className="flip-inner">
    <div className={`flip-face ${face} transition group-hover:shadow-md`} aria-hidden={flipped} inert={flipped||undefined}>
    <MealPhoto meal={meal}/>
    <div className="mt-3 flex items-start justify-between gap-3">
      <span className="flex flex-wrap gap-1.5"><span className="rounded-full bg-secondary/70 px-3 py-1 text-[10px] font-bold uppercase tracking-[.12em] text-primary">{meal.category}</span>{meal.isStarter&&<span className="rounded-full bg-sunset-ocean/10 px-3 py-1 text-[10px] font-bold uppercase tracking-[.12em] text-sunset-ocean" data-testid={`tag-starter-${meal.id}`}>Starter</span>}</span>
      <div className="flex gap-1">
        {onHide&&<button onClick={onHide} aria-label={`Hide ${meal.name}`} className="min-h-8 rounded-full px-2.5 text-[10px] font-bold text-muted-foreground hover:bg-muted" data-testid={`button-hide-starter-${meal.id}`}>Hide</button>}
        {onEdit&&<button aria-label={`Edit ${meal.name}`} onClick={onEdit} className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-primary"><Pencil size={14}/></button>}
        {onDelete&&<button aria-label={`Delete ${meal.name}`} onClick={onDelete} className="grid h-8 w-8 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-destructive"><Trash2 size={14}/></button>}
        {onAdd&&<button onClick={onAdd} aria-label={`Save ${meal.name}`} className="grid h-8 w-8 place-items-center rounded-full bg-primary text-primary-foreground"><Plus size={16}/></button>}
      </div>
    </div>
    <div className="mt-3 flex items-start justify-between gap-3">
      <h3 className="serif text-[22px] leading-tight">{meal.name}</h3>
      <span className="mt-1 inline-flex shrink-0 items-center gap-1 text-[10px] text-muted-foreground"><Clock3 size={12}/>{meal.prepMinutes}m</span>
    </div>
    <p className="mt-2 line-clamp-2 text-[12px] leading-relaxed text-muted-foreground">{meal.description}</p>
    {meal.sharedBy&&<p className="mt-2 text-[10px] font-semibold text-primary" data-testid={`text-recipe-credit-${meal.id}`}>Shared by {meal.sharedBy.displayName} · @{meal.sharedBy.username}</p>}
    {meal.source&&<RecipeSourceCredit source={meal.source} className="mt-2" testId={`text-recipe-source-${meal.id}`}/>}
    {hasRecipe&&<button type="button" onClick={()=>setFlipped(true)} className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-background/80 px-3 py-1.5 text-[11px] font-semibold text-primary" data-testid={`button-flip-meal-${meal.id}`}><RotateCcw size={12}/>{meal.ingredients.length>0?`${meal.ingredients.length} ingredients`:'The recipe'}{meal.instructions?.length?' · directions':''}</button>}
    </div>
    {hasRecipe&&<div className={`flip-face flip-back ${face} flex flex-col overflow-hidden`} aria-hidden={!flipped} inert={!flipped||undefined} data-testid={`card-meal-back-${meal.id}`}>
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-primary">The recipe</p><h3 className="serif mt-1 text-[21px] leading-tight">{meal.name}</h3></div>
        <button type="button" onClick={()=>setFlipped(false)} aria-label={`Turn ${meal.name} back over`} className="grid h-8 w-8 shrink-0 place-items-center rounded-full bg-muted text-muted-foreground" data-testid={`button-unflip-meal-${meal.id}`}><RotateCcw size={14}/></button>
      </div>
      <div className="scroll-hide mt-3 min-h-0 flex-1 overflow-y-auto overscroll-contain text-[12px] leading-relaxed text-muted-foreground">
        {meal.ingredients.length>0&&<section data-testid={`details-meal-ingredients-${meal.id}`}><p className="text-[11px] font-bold text-foreground">{meal.ingredients.length} ingredients</p><ul className="mt-1.5 space-y-1">{meal.ingredients.map(item=><li key={item} className="flex gap-2"><span className="mt-[7px] h-1.5 w-1.5 shrink-0 rounded-full bg-sunset-sun" aria-hidden="true"/>{item}</li>)}</ul></section>}
        {meal.instructions&&meal.instructions.length>0&&<section className="mt-4" data-testid={`details-meal-directions-${meal.id}`}><p className="text-[11px] font-bold text-foreground">Directions</p><ol className="mt-1.5 list-decimal space-y-1.5 pl-4">{meal.instructions.map((step,index)=><li key={`${meal.id}-step-${index}`}>{step}</li>)}</ol></section>}
      </div>
      <p className="mt-2 text-center text-[10px] font-semibold text-muted-foreground">Tap to turn it back over</p>
    </div>}
    </div>
  </article>
}

/** Prices for this household: a price it actually paid beats a store-adjusted guess. */
function groceryPricing(data:AppData){
  const priceFor=(price:number,itemStore?:string)=>price*(storeFactors[storeOf({store:itemStore},data.prefs)]??1);
  const receiptPrice=(name:string)=>receiptPriceFor(data.priceHistory,name);
  const costOf=(g:Pick<GroceryChoice,'name'|'priceEstimate'|'store'>)=>receiptPrice(g.name)?.lastPrice??priceFor(g.priceEstimate,g.store);
  /** What a receipt says it costs; nothing until one does, so no guessed price is shown. */
  const knownCost=(g:Pick<GroceryChoice,'name'>)=>receiptPrice(g.name)?.lastPrice;
  return {priceFor,receiptPrice,costOf,knownCost};
}
/** Stores to offer for an item: the household's own first, then the common ones. */
function storeOptionsFor(prefs:Prefs,current?:string){
  const list=householdStores(prefs);
  for(const name of [current??'',...STORE_CHOICES]) if(name&&!list.some(item=>sameStore(item,name)))list.push(name);
  return list;
}
/**
 * The stores to swipe, in route order: the household's stores plus any other
 * store something on file is bought at. A backup store only appears once
 * something is waiting in its deck.
 */
function deckStoresFor(data:AppData){
  const list=householdStores(data.prefs).filter(name=>storeRole(data.prefs,name)!=='backup'||data.groceries.some(g=>inGroceryDeck(data,g)&&sameStore(storeOf(g,data.prefs),name)));
  for(const item of data.groceries){const name=storeOf(item,data.prefs);if(!list.some(store=>sameStore(store,name)))list.push(name);}
  return list;
}
const STARTER_GROCERY_IDS=new Set(starterGroceries.map(item=>item.id));
/**
 * A store's list, like a checklist note: everything the household typed,
 * pasted or kept for that store, needed this week or not. A built-in starter
 * suggestion counts only once someone has put it on a list. The swipe deck
 * goes through exactly this, and nothing else.
 */
function inGroceryDeck(_data:AppData,item:GroceryChoice){
  return !STARTER_GROCERY_IDS.has(item.id)||item.selected||Boolean(item.purchasedAt);
}
const onStoreList=inGroceryDeck;
/** Typed items go straight onto a store's list; anything already on file is reused. */
function addTypedGroceries(data:AppData,text:string,store:string){
  const result=addToStoreList(data.groceries,text,store,({name,category,store:itemStore}):GroceryChoice=>({id:crypto.randomUUID(),name,category,priceEstimate:receiptPriceFor(data.priceHistory,name)?.lastPrice??PRICE_GUESS[category]??3.5,selected:true,checked:false,store:itemStore}));
  return {data:{...data,groceries:result.groceries},added:result.added};
}

/**
 * A list item's name you can tap to fix, like a line in a note: it turns into a
 * field, and return or tapping away saves it (Escape puts it back).
 */
function EditableName({value,onSave,className='',testId}:{value:string;onSave:(name:string)=>void;className?:string;testId:string}){
  const [editing,setEditing]=useState(false);
  const [draft,setDraft]=useState(value);
  const finish=(save:boolean)=>{
    const name=draft.replace(/\s+/g,' ').trim().slice(0,80);
    if(save&&name&&name!==value)onSave(name);
    setEditing(false);
  };
  if(editing)return <input autoFocus value={draft} onChange={event=>setDraft(event.target.value)} onBlur={()=>finish(true)} onKeyDown={event=>{if(event.key==='Enter'){event.preventDefault();finish(true);}if(event.key==='Escape')finish(false);}} maxLength={80} enterKeyHint="done" aria-label="Item name" className={`field w-full bg-card px-2 py-1 ${className}`} data-testid={`input-${testId}`}/>;
  return <button type="button" onClick={()=>{setDraft(value);setEditing(true);}} aria-label={`Rename ${value}`} className="block w-full text-left [overflow-wrap:anywhere]" data-testid={`button-${testId}`}><span className={className}>{value}</span></button>;
}

/** One text field for adding to a list: type a name (or a few, comma-separated) and press return. */
function QuickAdd({store,stores,onAdd,testId,placeholder,listName}:{store:string;stores?:string[];onAdd:(text:string,store:string)=>string[];testId:string;placeholder?:string;listName?:string}){
  const [text,setText]=useState('');
  const [target,setTarget]=useState(store);
  const [note,setNote]=useState('');
  const chosen=stores?.some(name=>sameStore(name,target))?target:store;
  const submit=(event:FormEvent)=>{
    event.preventDefault();
    const added=onAdd(text,chosen);
    if(!added.length)return;
    setText('');
    const where=listName??`the ${chosen} list`;
    setNote(added.length===1?`${added[0]} is on ${where}.`:`${added.length} things added to ${where}.`);
  };
  return <form onSubmit={submit} data-testid={testId}>
    <div className="flex items-center gap-2">
      {stores&&stores.length>1&&<label className="relative shrink-0"><span className="sr-only">Store</span><select value={chosen} onChange={event=>{setTarget(event.target.value);setNote('');}} className="field h-[42px] max-w-[132px] appearance-none bg-card py-0 pr-7 font-semibold" data-testid={`${testId}-store`}>{stores.map(name=><option key={name} value={name}>{name}</option>)}</select><ChevronDown size={14} className="pointer-events-none absolute right-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"/></label>}
      <input value={text} onChange={event=>{setText(event.target.value);setNote('');}} placeholder={placeholder??`Add to ${chosen}: milk, 2 lb chicken…`} aria-label={listName?`Add something to ${listName}`:`Add something to the ${chosen} list`} enterKeyHint="enter" autoComplete="off" className="field h-[42px] min-w-0 flex-1 bg-card" data-testid={`${testId}-input`}/>
      <button type="submit" disabled={!text.trim()} aria-label={listName?`Add to ${listName}`:`Add to the ${chosen} list`} className="grid h-[42px] w-[42px] shrink-0 place-items-center rounded-full bg-primary text-primary-foreground disabled:opacity-45" data-testid={`${testId}-submit`}><Plus size={17}/></button>
    </div>
    {note&&<p role="status" className="mt-1.5 text-[11px] font-semibold text-success" data-testid={`${testId}-status`}>{note}</p>}
  </form>;
}

/**
 * Every store's list in one place, like a shared checklist note: a tick means
 * you need it this week (it's on the list to shop), no tick means not this
 * time. Nothing the household entered is hidden; names can be fixed in place.
 */
function StoreLists({data,setData}:{data:AppData;setData:(d:AppData)=>void}){
  const items=data.groceries.filter(g=>onStoreList(data,g));
  const groups=groupByStore(items,data.prefs);
  const [closed,setClosed]=useState<Set<string>>(()=>new Set());
  const [undo,setUndo]=useState<{message:string;groceries:GroceryChoice[]}|null>(null);
  useEffect(()=>{if(!undo)return;const timer=window.setTimeout(()=>setUndo(null),6000);return()=>window.clearTimeout(timer);},[undo]);
  const update=(id:string,patch:Partial<GroceryChoice>)=>setData({...data,groceries:data.groceries.map(g=>g.id===id?{...g,...patch}:g)});
  const toggle=(g:GroceryChoice)=>update(g.id,g.selected?{selected:false,checked:false}:{selected:true,checked:false,purchasedAt:undefined});
  const remove=(g:GroceryChoice)=>{setUndo({message:`${g.name} is off the ${storeOf(g,data.prefs)} list.`,groceries:data.groceries});setData({...data,groceries:data.groceries.filter(item=>item.id!==g.id)});};
  const slug=(name:string)=>name.toLowerCase().replace(/[^a-z0-9]+/g,'-');
  return <section className="mb-9 rounded-[25px] border border-border/70 bg-card p-5 soft-shadow md:p-7" data-testid="panel-store-lists">
    <div className="mb-4 flex items-start justify-between gap-3"><div><p className="text-[10px] font-bold uppercase tracking-[.16em] text-primary">Your lists</p><h2 className="serif mt-1 text-[26px] leading-tight">Every store, every item.</h2><p className="mt-1 text-[13px] leading-relaxed text-muted-foreground">A tick means you need it this week. Swipe a store’s list to go through it fast.</p></div>
      <Link href="/together" className="bouncy flex h-10 shrink-0 items-center gap-1.5 rounded-full bg-primary px-4 text-[13px] font-semibold text-primary-foreground" data-testid="link-lists-swipe"><Heart size={14}/> Swipe</Link></div>
    <div className="space-y-3">{groups.map(({store,items:storeItems})=>{const open=!closed.has(store);const needed=storeItems.filter(g=>g.selected).length;return <div key={store} className="overflow-hidden rounded-2xl border border-border/70" data-testid={`list-store-${slug(store)}`}>
      <button type="button" aria-expanded={open} onClick={()=>setClosed(current=>{const next=new Set(current);if(next.has(store))next.delete(store);else next.add(store);return next;})} className="flex w-full items-center justify-between gap-3 bg-muted/40 px-4 py-3 text-left" data-testid={`button-list-toggle-${slug(store)}`}><span className="serif text-[20px] leading-tight">{store}</span><span className="flex items-center gap-2 text-[12px] font-semibold text-muted-foreground">{storeItems.length?`${needed} of ${storeItems.length} needed`:'Empty'}<ChevronDown size={15} className={`transition ${open?'rotate-180':''}`}/></span></button>
      {open&&<div className="px-3 pb-3">
        {storeItems.length>0&&<ul className="divide-y divide-border/50">{storeItems.map(g=><li key={g.id} className="flex items-start gap-3 py-2" data-testid={`row-list-item-${g.id}`}>
          <button type="button" role="checkbox" aria-checked={g.selected} onClick={()=>toggle(g)} aria-label={g.selected?`${g.name}: needed this week. Tap to untick`:`${g.name}: not needed. Tap to tick`} className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-md border ${g.selected?'border-primary bg-primary text-primary-foreground':'border-border bg-background text-transparent'}`} data-testid={`checkbox-list-item-${g.id}`}><Check size={14}/></button>
          <div className="min-w-0 flex-1"><EditableName value={g.name} onSave={name=>update(g.id,{name})} className={`text-[15px] leading-snug ${g.selected?'font-semibold':'text-muted-foreground'}`} testId={`name-list-item-${g.id}`}/></div>
          <button type="button" onClick={()=>remove(g)} aria-label={`Delete ${g.name} from the ${store} list`} className="-mr-1 grid h-7 w-7 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive" data-testid={`button-list-delete-${g.id}`}><X size={14}/></button>
        </li>)}</ul>}
        <div className="mt-2"><QuickAdd store={store} onAdd={(text,target)=>{const result=addTypedGroceries(data,text,target);if(result.added.length)setData(result.data);return result.added;}} testId={`quick-add-list-${slug(store)}`} placeholder={`Add to ${store}…`}/></div>
      </div>}
    </div>;})}</div>
    {undo&&<div role="status" className="mt-3 flex items-center justify-between gap-3 rounded-2xl bg-muted px-4 py-2.5 text-[13px]"><span>{undo.message}</span><button type="button" onClick={()=>{setData({...data,groceries:undo.groceries});setUndo(null);}} className="font-semibold text-primary" data-testid="button-lists-undo">Undo</button></div>}
  </section>;
}

/** Tick the stores the household shops at; the first is the usual stop and anchors estimates. */
/**
 * Where you shop: which stores, in the order you visit them on errand day
 * (the list follows it), and what each one is for.
 */
function StoresPanel({prefs,onChange}:{prefs:Prefs;onChange:(stores:string[],main:string,roles:Record<string,StoreRole>)=>void}){
  const stores=householdStores(prefs);
  const roles=prefs.storeRoles??{};
  const [adding,setAdding]=useState('');
  const options=[...stores,...STORE_CHOICES.filter(choice=>!stores.some(store=>sameStore(store,choice)))];
  const save=(next:string[],main=prefs.store,nextRoles=roles)=>{if(next.length)onChange(next,main,nextRoles);};
  const toggle=(name:string)=>{
    const on=stores.some(store=>sameStore(store,name));
    save(on?stores.filter(store=>!sameStore(store,name)):[...stores,name]);
  };
  const add=(event:FormEvent)=>{
    event.preventDefault();
    const name=cleanStoreName(adding);
    if(!name)return;
    if(!stores.some(store=>sameStore(store,name)))save([...stores,name]);
    setAdding('');
  };
  const move=(index:number,by:number)=>{
    const next=[...stores];const to=index+by;
    if(to<0||to>=next.length)return;
    [next[index],next[to]]=[next[to],next[index]];
    save(next);
  };
  const setRole=(name:string,role:StoreRole)=>{
    const key=name.toLocaleLowerCase();
    const nextRoles={...roles};
    if(role==='main'){
      // The old main store becomes a now-and-then stop until it's given a job.
      delete nextRoles[key];
      save(stores,name,nextRoles);
      return;
    }
    nextRoles[key]=role;
    const main=sameStore(name,prefs.store)?stores.find(store=>!sameStore(store,name))??name:prefs.store;
    delete nextRoles[main.toLocaleLowerCase()];
    save(stores,main,nextRoles);
  };
  return <section className="rounded-[22px] border border-border/70 bg-card p-5" data-testid="panel-shop-stores">
    <div className="mb-3 flex items-center gap-2 text-primary"><ShoppingCart size={17}/><span className="text-[10px] font-bold uppercase tracking-[.16em]">Where you shop</span></div>
    <div className="flex flex-wrap gap-1.5" role="group" aria-label="Stores you shop at">{options.map(name=>{const on=stores.some(store=>sameStore(store,name));return <button key={name} type="button" role="checkbox" aria-checked={on} onClick={()=>toggle(name)} className={`inline-flex min-h-9 items-center gap-1 rounded-full border px-3 text-[11px] font-semibold ${on?'border-primary bg-sunset-salmon/20 text-foreground':'border-border bg-background text-muted-foreground'}`} data-testid={`button-shop-store-${name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`}>{on&&<Check size={12} aria-hidden="true"/>}{name}</button>;})}</div>
    <form onSubmit={add} className="mt-3 flex items-center gap-2"><input value={adding} onChange={event=>setAdding(event.target.value)} maxLength={40} placeholder="Another store, e.g. Publix" aria-label="Add another store" className="field h-10 min-w-0 flex-1" data-testid="input-shop-new-store"/><button type="submit" disabled={!adding.trim()} aria-label="Add this store" className="grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border bg-background text-primary disabled:opacity-45" data-testid="button-shop-add-store"><Plus size={15}/></button></form>
    {stores.length>1&&<div className="mt-4"><p className="text-[12px] font-bold">Your errand route</p><p className="mt-0.5 text-[11px] text-muted-foreground">Put stores in the order you visit them; your list follows it.</p>
      <ol className="mt-2 divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/60" data-testid="list-store-route">{stores.map((name,index)=>{const role=storeRole(prefs,name);const slug=name.toLowerCase().replace(/[^a-z0-9]+/g,'-');return <li key={name} className="flex items-center gap-2 px-3 py-2" data-testid={`row-store-${slug}`}>
        <span className="grid h-6 w-6 shrink-0 place-items-center rounded-full bg-secondary text-[11px] font-bold text-primary" aria-hidden="true">{index+1}</span>
        <div className="min-w-0 flex-1"><p className="truncate text-[14px] font-semibold">{name}</p><span className="relative inline-flex text-[12px]"><select value={role} onChange={event=>setRole(name,event.target.value as StoreRole)} className="appearance-none bg-transparent py-0.5 pr-5 font-semibold text-primary" aria-label={`What ${name} is for`} data-testid={`select-store-role-${slug}`}>{(Object.keys(STORE_ROLE_LABELS) as StoreRole[]).map(option=><option key={option} value={option}>{STORE_ROLE_LABELS[option]}</option>)}</select><ChevronDown size={12} className="pointer-events-none absolute right-0 top-1/2 -translate-y-1/2 text-primary"/></span></div>
        <button type="button" onClick={()=>move(index,-1)} disabled={index===0} aria-label={`Move ${name} earlier`} className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-muted disabled:opacity-30" data-testid={`button-store-up-${slug}`}><ArrowUp size={15}/></button>
        <button type="button" onClick={()=>move(index,1)} disabled={index===stores.length-1} aria-label={`Move ${name} later`} className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-muted disabled:opacity-30" data-testid={`button-store-down-${slug}`}><ArrowDown size={15}/></button>
      </li>;})}</ol>
      <p className="mt-2 text-[11px] leading-relaxed text-muted-foreground">Food you add without picking a store goes to your main grocery store; household things go to your household store. Backup stores only show up to swipe once something’s on their list.</p>
    </div>}
  </section>;
}

/** Quick buttons for "how many?" on a counted pantry item: 1, 2, … and All. */
function CountChoice({label,count,value,onChoose,testId}:{label:string;count:number;value?:number;onChoose:(n:number)=>void;testId:string}){
  const options=Array.from({length:Math.min(count-1,11)},(_,i)=>i+1);
  return <fieldset><legend className="mb-2 text-[13px] font-semibold">{label}</legend><div className="flex flex-wrap gap-2">{options.map(n=><button key={n} type="button" aria-pressed={value===n} onClick={()=>onChoose(n)} className={`h-11 min-w-11 rounded-full border px-3 font-semibold ${value===n?'border-primary bg-primary text-primary-foreground':'border-border bg-card text-primary'}`} data-testid={`button-${testId}-${n}`}><span className="text-[15px]">{n}</span></button>)}<button type="button" aria-pressed={value===count} onClick={()=>onChoose(count)} className={`h-11 rounded-full border px-4 font-semibold ${value===count?'border-primary bg-primary text-primary-foreground':'border-border bg-card text-primary'}`} data-testid={`button-${testId}-all`}><span className="text-[15px]">All {count}</span></button></div></fieldset>;
}
const DECK_KEY='cartucopia:deck:';
/**
 * Where someone got to in a store's deck, so leaving halfway and coming back
 * carries on. Cards removed since are dropped, new ones join the end, and a
 * finished or week-old deck starts fresh.
 */
function resumeDeck(store:string,fresh:string[],existing:Set<string>):{ids:string[];index:number}{
  try{
    const raw=localStorage.getItem(DECK_KEY+store.toLocaleLowerCase());
    const saved=raw?JSON.parse(raw) as {ids:string[];index:number;at:number}:null;
    if(!saved||!Array.isArray(saved.ids)||Date.now()-saved.at>7*86_400_000||saved.index>=saved.ids.length)return {ids:fresh,index:0};
    const seen=saved.ids.slice(0,saved.index).filter(id=>existing.has(id));
    const rest=saved.ids.slice(saved.index).filter(id=>fresh.includes(id));
    const added=fresh.filter(id=>!saved.ids.includes(id));
    if(!rest.length&&!added.length)return {ids:fresh,index:0};
    return {ids:[...seen,...rest,...added],index:seen.length};
  }catch{return {ids:fresh,index:0};}
}
function saveDeck(store:string,ids:string[],index:number){
  try{
    const key=DECK_KEY+store.toLocaleLowerCase();
    if(!ids.length||index>=ids.length)localStorage.removeItem(key);
    else localStorage.setItem(key,JSON.stringify({ids,index,at:Date.now()}));
  }catch{}
}

/**
 * The grocery swipe: pick a store, then go through everything the household buys
 * there, one card at a time. Right (or ✓) puts it on that store's list, left leaves
 * it off this trip. At the end, anything else can be typed straight onto the list.
 */
function GroceryDeck({data:rawData,setData,store,onStoreChange,onSeeList,embedded=false}:{data:AppData;setData:(d:AppData)=>void;store:string;onStoreChange:(store:string)=>void;onSeeList:()=>void;embedded?:boolean}){
  // Inside the Swipe tab's panel the deck drops its own box, so the card isn't nested three deep.
  const pad=embedded?'px-0':'px-5 md:px-7';
  const data=rawData;
  const atStore=(g:GroceryChoice)=>sameStore(storeOf(g,data.prefs),store);
  // The cards are fixed when the deck opens, so saying yes doesn't reshuffle what's left.
  // A deck left halfway picks up where it was (per store, on this phone).
  const [saved]=useState(()=>resumeDeck(store,data.groceries.filter(g=>inGroceryDeck(data,g)&&atStore(g)).map(g=>g.id),new Set(data.groceries.map(g=>g.id))));
  const [deckIds,setDeckIds]=useState(saved.ids);
  const [index,setIndex]=useState(saved.index); const [budgetMode,setBudgetMode]=useState(false);
  const [duplicateConfirmation,setDuplicateConfirmation]=useState<GroceryChoice|null>(null);
  useEffect(()=>{saveDeck(store,deckIds,index);},[store,deckIds,index]);
  const thisWeek=mondayOf(localDateKey());
  const plannedMeals=currentWeekMeals(data.mealPlan);
  const foodPantry=data.pantry.filter(isFoodItem);
  const needFor=(item:Pick<GroceryChoice,'name'>)=>calculateGroceryNeed(item.name,plannedMeals,foodPantry);
  const {receiptPrice,costOf}=groceryPricing(data);
  const byId=new Map(data.groceries.map(g=>[g.id,g]));
  const deck=deckIds.map(id=>byId.get(id)).filter((g):g is GroceryChoice=>Boolean(g));
  const current=deck[index];
  const currentNeed=current?needFor(current):null;
  const allDone=index>=deck.length;
  const onListHere=data.groceries.filter(g=>g.selected&&atStore(g)).length;
  const pickedCount=data.groceries.filter(g=>g.selected).length;
  const stores=deckStoresFor(data);
  const leftAt=(name:string)=>data.groceries.filter(g=>inGroceryDeck(data,g)&&sameStore(storeOf(g,data.prefs),name)).length;
  const nextStore=stores.find(name=>!sameStore(name,store)&&leftAt(name)>0);
  const skippedHere=data.groceries.filter(g=>onStoreList(data,g)&&atStore(g)&&!g.selected).length;
  const update=(id:string,patch:Partial<GroceryChoice>)=>setData({...data,groceries:data.groceries.map(g=>g.id===id?{...g,...patch}:g)});
  const commitDecision=(item:GroceryChoice,yes:boolean)=>{
    const need=needFor(item);
    {
      if(yes)setData({...data,groceries:data.groceries.map(g=>g.id===item.id?acceptDecision(g,item):g)});
      else {
        // "Not this trip" unticks it, like a checklist note.
        const groceries=item.selected?data.groceries.map(g=>g.id===item.id?{...g,selected:false,checked:false}:g):data.groceries;
        const shouldCountAvoided=need.fullyCovered||(need.noMealUses&&need.alreadyInPantry);
        const alreadyCounted=data.overbuyAvoided.some(event=>mondayOf(event.avoidedAt.slice(0,10))===thisWeek&&event.itemName.toLocaleLowerCase()===item.name.toLocaleLowerCase());
        const overbuyAvoided=shouldCountAvoided&&!alreadyCounted
          ? [...data.overbuyAvoided,{id:crypto.randomUUID(),itemName:item.name,avoidedAt:localDateKey(),estimatedCost:costOf(item)}]
          : data.overbuyAvoided;
        setData({...data,groceries,overbuyAvoided});
      }
      setIndex(value=>value+1);
    }
  };
  // The card follows the finger; a yes for something already in the pantry asks first.
  const swapping=useRef<GroceryChoice|null>(null);
  const {ref:cardRef,fling}=useSwipeCard<HTMLDivElement>({
    cardKey:current?.id,
    enabled:Boolean(current),
    allow:yes=>{
      const item=swapping.current??current;
      if(!item)return false;
      if(yes&&needFor(item).alreadyInPantry){swapping.current=null;setDuplicateConfirmation(item);return false;}
      return true;
    },
    onSwipe:yes=>{
      const item=swapping.current??current;
      swapping.current=null;
      if(item)commitDecision(item,yes);
    },
  });
  const decide=(yes:boolean)=>fling(yes);
  const acceptCheaperSwap=()=>{
    if(!current?.cheaperAlternative)return;
    swapping.current=swapToCheaper(current);
    fling(true);
  };
  const goAgain=()=>{setDeckIds(data.groceries.filter(g=>inGroceryDeck(data,g)&&atStore(g)).map(g=>g.id));setIndex(0);};
  const many=deck.length>10;
  return <section className={embedded?'mt-3 overflow-x-clip':'overflow-hidden rounded-[28px] border border-border/70 bg-card soft-shadow'} data-testid="panel-grocery-deck">
    <div className={`flex gap-1.5 overflow-x-auto border-b border-border/60 py-3 ${pad}`} role="group" aria-label="Choose a store to swipe">{stores.map(name=>{const on=sameStore(name,store);return <button key={name} type="button" aria-pressed={on} onClick={()=>{if(!on)onStoreChange(name);}} className={`shrink-0 rounded-full border px-3 py-1.5 text-[11px] font-semibold ${on?'border-primary bg-primary text-primary-foreground':'border-border bg-background text-muted-foreground'}`} data-testid={`button-deck-store-${name.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`}>{name} · {leftAt(name)}</button>;})}</div>
    <div className={`flex items-center justify-between gap-5 border-b border-border/60 py-4 ${pad}`}><div className="min-w-0"><span className="text-[10px] font-bold uppercase tracking-[.18em] text-primary">{store} · {deck.length?`${Math.min(index+1,deck.length)} of ${deck.length}`:'nothing to go through'}</span><p className="mt-1 text-xs text-muted-foreground">Swipe right if you need it, left if not. Or tap a button.</p></div><button onClick={onSeeList} className="shrink-0 text-xs font-semibold text-primary underline underline-offset-4" data-testid="button-deck-see-list">See list {pickedCount>0&&`(${pickedCount})`}</button></div>
    {!allDone&&current?<div className={embedded?'py-5':'px-3 py-5 sm:px-5 md:px-10 md:py-9'}><div className="mx-auto max-w-[580px]">
      <div className="relative mx-auto max-w-[460px]">
      {index+1<deck.length&&<div aria-hidden="true" className="absolute inset-x-4 -bottom-2.5 top-3 rounded-[28px] bg-sunset-sun-soft"/>}
      <div ref={cardRef} className="swipe-card swipe-drag relative overflow-hidden rounded-[28px] bg-sunset-coral-soft px-5 py-6 text-center md:p-10" key={current.id} data-testid={`card-grocery-${current.id}`}>
        <span className="swipe-stamp swipe-stamp-yes" aria-hidden="true">Need it</span><span className="swipe-stamp swipe-stamp-no" aria-hidden="true">Not this trip</span>
        <div className="absolute -right-14 -top-16 h-44 w-44 rounded-full border-[26px] border-secondary/70"/><span className="relative mx-auto mb-4 grid h-[72px] w-[72px] place-items-center rounded-[24px] bg-card/80 text-primary">{iconFor(iconKeyFor(current.name),34)}</span><span className="relative rounded-full bg-card/70 px-3 py-1 text-[10px] font-bold uppercase tracking-[.15em] text-muted-foreground">{current.category}</span><h3 className="serif relative mt-4 text-[30px] leading-tight">{current.name}</h3>{current.selected&&<p className="relative mt-2 inline-flex items-center gap-1 rounded-full bg-card/80 px-3 py-1 text-[12px] font-semibold text-primary" data-testid="text-current-on-list"><Check size={12}/> On this week’s list</p>}{receiptPrice(current.name)&&<p className="relative mt-1 text-sm text-muted-foreground">${receiptPrice(current.name)!.lastPrice.toFixed(2)}<span className="ml-1 text-xs text-sunset-ocean" data-testid="text-current-receipt-price">· last receipt</span></p>}
        {currentNeed&&(currentNeed.alreadyInPantry||!currentNeed.noMealUses)&&<div className="relative mt-4 flex flex-wrap justify-center gap-1.5" data-testid="panel-grocery-need-hint">
          {!currentNeed.noMealUses&&<span className="rounded-full bg-card/75 px-3 py-1.5 text-[12px] font-semibold text-primary" data-testid="text-grocery-need-usage">{currentNeed.quantityLabel} · {currentNeed.usageLabel}</span>}
          {currentNeed.alreadyInPantry&&<span className="rounded-full bg-success-soft px-3 py-1.5 text-[12px] font-semibold text-success" data-testid="notice-already-in-pantry">Already in your pantry</span>}
        </div>}
        <label className="relative mx-auto mt-4 flex max-w-[245px] items-center justify-between gap-3 rounded-full bg-card/70 px-4 py-2 text-xs text-muted-foreground">Buying at <select value={storeOf(current,data.prefs)} onChange={e=>update(current.id,{store:e.target.value})} className="max-w-[140px] bg-transparent text-right font-semibold outline-none" data-testid="select-current-item-store">{storeOptionsFor(data.prefs,storeOf(current,data.prefs)).map(name=><option key={name} value={name}>{name}</option>)}</select></label>
        {budgetMode&&current.cheaperAlternative&&<div className="relative mt-4 flex flex-col items-center gap-2"><span className="inline-flex items-center gap-2 rounded-full bg-warning-soft px-3 py-2 text-xs font-medium text-warning"><ArrowDown size={14}/> A gentler swap: {current.cheaperAlternative}</span><button onClick={acceptCheaperSwap} className="rounded-full border border-warning px-4 py-2 text-xs font-semibold text-warning hover:bg-warning-soft" data-testid="button-accept-budget-swap">Yes, choose the swap</button></div>}
        <div className="relative mt-7 flex items-center justify-center gap-5"><button onClick={()=>decide(false)} aria-label={currentNeed?.alreadyInPantry?'Skip this item because it is already in the pantry':'Skip this grocery'} className={`grid h-[54px] w-[54px] place-items-center rounded-full border shadow-sm transition hover:scale-105 ${currentNeed?.alreadyInPantry?'border-success bg-success-soft text-success':'border-border bg-card text-muted-foreground hover:text-destructive'}`} data-testid="button-skip-grocery"><X size={22}/></button><span className="text-[10px] uppercase tracking-[.14em] text-muted-foreground">{currentNeed?.alreadyInPantry?'skip pantry match':'not this trip'}</span><button onClick={()=>decide(true)} aria-label="Add this grocery" className="grid h-[60px] w-[60px] place-items-center rounded-full bg-primary text-primary-foreground shadow-sm transition hover:scale-105" data-testid="button-add-grocery"><Check size={24}/></button></div>
      </div>
      </div>
      <div className="mt-5 flex flex-col items-center justify-between gap-3 sm:flex-row"><button onClick={()=>setBudgetMode(!budgetMode)} className={`flex items-center gap-2 rounded-full px-3 py-2 text-xs font-semibold ${budgetMode?'bg-warning-soft text-warning':'text-muted-foreground hover:bg-muted'}`} data-testid="button-budget-swaps"><CircleDollarSign size={15}/>{budgetMode?'Budget swaps on':'Keep it budget-friendly'}</button><button onClick={()=>setIndex(deck.length)} className="flex items-center gap-2 text-xs font-semibold text-primary" data-testid="button-deck-skip-to-end">Done with {store} <ArrowRight size={14}/></button></div>
      {many
        ? <div className="mx-auto mt-6 h-1.5 max-w-[320px] overflow-hidden rounded-full bg-border" aria-hidden="true"><div className="h-full rounded-full bg-primary transition-all" style={{width:`${Math.round((index/deck.length)*100)}%`}}/></div>
        : <div className="mt-6 flex flex-wrap justify-center gap-1.5" aria-hidden="true">{deck.map((g,i)=><span key={g.id} className={`h-1.5 rounded-full transition-all ${i===index?'w-6 bg-accent':i<index?'w-1.5 bg-primary':'w-1.5 bg-border'}`} />)}</div>}
    </div></div>:<div className="px-5 py-10 text-center" data-testid="state-deck-done"><span className="mx-auto mb-4 grid h-14 w-14 place-items-center rounded-2xl bg-secondary text-primary"><CheckCircle2 size={25}/></span><h3 className="serif text-2xl">{deck.length?`That’s the whole ${store} list.`:`Nothing to go through for ${store} yet.`}</h3><p className="mt-2 text-sm text-muted-foreground">{onListHere} {onListHere===1?'thing':'things'} on the {store} list. Need anything else from there?</p>
      <div className="mx-auto mt-5 max-w-[440px] text-left"><QuickAdd store={store} onAdd={(text,target)=>{const result=addTypedGroceries(data,text,target);if(result.added.length)setData(result.data);return result.added;}} testId="quick-add-deck"/></div>
      <div className="mt-5 flex flex-wrap justify-center gap-2"><button onClick={onSeeList} className="rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground" data-testid="button-deck-review-list">See the list ({pickedCount})</button>{nextStore&&<button onClick={()=>onStoreChange(nextStore)} className="rounded-full border border-border bg-card px-5 py-3 text-sm font-semibold text-primary" data-testid="button-deck-next-store">Next: {nextStore}</button>}{skippedHere>0&&<button onClick={goAgain} className="rounded-full border border-border bg-card px-5 py-3 text-sm font-semibold text-muted-foreground" data-testid="button-deck-again">Go through {store} again</button>}</div>
    </div>}
    {duplicateConfirmation&&<Modal title={needFor(duplicateConfirmation).fullyCovered?'Already in your pantry':'Pantry match found'} onClose={()=>setDuplicateConfirmation(null)}><div className="space-y-4"><div className="rounded-2xl bg-success-soft p-4"><p className="text-sm font-semibold">{needFor(duplicateConfirmation).fullyCovered?`You’ve already got enough ${duplicateConfirmation.name} for the meals planned.`:`There’s already ${needFor(duplicateConfirmation).pantryMatches.join(', ')} in your pantry.`}</p><p className="mt-1 text-xs leading-relaxed text-muted-foreground">{needFor(duplicateConfirmation).fullyCovered?'Skipping this duplicate can save a little money and make room for what you need next.':'The planned amount may be different, so you can still add more if the pantry amount will not cover your meals.'}</p></div><div className="flex gap-2"><button onClick={()=>{commitDecision(duplicateConfirmation,false);setDuplicateConfirmation(null);}} className="flex-1 rounded-full border border-border py-3 text-sm font-semibold text-muted-foreground" data-testid="button-skip-duplicate-grocery">{needFor(duplicateConfirmation).fullyCovered?'Skip duplicate':'Skip for now'}</button><button onClick={()=>{commitDecision(duplicateConfirmation,true);setDuplicateConfirmation(null);}} className="flex-1 rounded-full bg-primary py-3 text-sm font-semibold text-primary-foreground" data-testid="button-buy-duplicate-grocery">Add more</button></div></div></Modal>}
  </section>;
}

/** Used up or tossed, it's still something the household buys: keep it for the deck. */
function rememberProduct(data:AppData,item:PantryItem):GroceryChoice[]{
  const key=itemKey(item.name);
  if(!key||data.groceries.some(g=>itemKey(g.name)===key))return data.groceries;
  const category=item.category||categoryGuess(item.name);
  // Back on the list of the store it came from (a receipt's "ALDI #42" is Aldi), else the right store for its shelf.
  const boughtAt=data.purchases.find(trip=>trip.id===item.fromPurchaseId)?.store?.toLocaleLowerCase();
  const store=(boughtAt&&householdStores(data.prefs).find(name=>{const own=name.toLocaleLowerCase();return boughtAt===own||boughtAt.startsWith(`${own} `);}))||storeForNew(data.prefs,category);
  return [...data.groceries,{id:crypto.randomUUID(),name:item.name,category,priceEstimate:item.paidPrice??item.estimatedCost??PRICE_GUESS[category]??3.5,selected:false,checked:false,store}];
}

/** Which store's deck to open first: one named in the address, else the first with cards left. */
function firstDeckStore(data:AppData,requested=''){
  const stores=deckStoresFor(data);
  const named=requested&&stores.find(name=>sameStore(name,requested));
  if(named)return named;
  return stores.find(name=>data.groceries.some(g=>inGroceryDeck(data,g)&&sameStore(storeOf(g,data.prefs),name)))??data.prefs.store;
}

/** The Swipe tab's grocery side: the same deck, opening the list on Shop when asked. */
function SwipeGroceryDeck({data,setData}:{data:AppData;setData:(d:AppData)=>void}){
  const [,navigate]=useLocation();
  const [store,setStore]=useState(()=>firstDeckStore(data));
  return <GroceryDeck key={store} data={data} setData={setData} store={store} onStoreChange={setStore} onSeeList={()=>navigate('/shop?view=list')} embedded/>;
}

function ShopPage({data,setData,onScanReceipt}:{data:AppData;setData:(d:AppData)=>void;onScanReceipt:()=>void}){
  const pantrySuggest = useSuggestMeals();
  const requestedStore=useQueryParam('store');
  const requestedView=useQueryParam('view');
  const [mode,setMode]=useState<'choose'|'review'>(()=>requestedStore?'choose':requestedView==='list'||data.groceries.some(g=>g.selected)?'review':'choose');
  const [deckStore,setDeckStore]=useState(()=>firstDeckStore(data,requestedStore));
  const [customOpen,setCustomOpen]=useState(false); const [customName,setCustomName]=useState(''); const [customPrice,setCustomPrice]=useState('3.99'); const [customStore,setCustomStore]=useState(''); const [customCategory,setCustomCategory]=useState<Category>('Household');
  const [sharedList]=useState(()=>takeQueryParam('pasteList')); const [listImportOpen,setListImportOpen]=useState(()=>sharedList!=='');
  const [finishShoppingOpen,setFinishShoppingOpen]=useState(false); const [receiptTotal,setReceiptTotal]=useState('');
  const [pantrySuggestions,setPantrySuggestions]=useState<MealSuggestion[]>([]);
  const [pantrySuggestError,setPantrySuggestError]=useState('');
  const thisWeek=mondayOf(localDateKey());
  const plannedMeals=currentWeekMeals(data.mealPlan);
  const foodPantry=data.pantry.filter(isFoodItem);
  const needFor=(item:Pick<GroceryChoice,'name'>)=>calculateGroceryNeed(item.name,plannedMeals,foodPantry);
  const {priceFor,receiptPrice,costOf,knownCost}=groceryPricing(data);
  const stores=householdStores(data.prefs);
  // Totals count only receipt prices; anything not bought before has no price yet.
  const knownSum=(items:GroceryChoice[])=>items.reduce((sum,g)=>sum+(knownCost(g)??0),0);
  const priceLine=(items:GroceryChoice[])=>{const priced=items.filter(g=>knownCost(g)!==undefined).length;return priced===0?'no receipt prices yet':`$${knownSum(items).toFixed(2)}${priced<items.length?` for ${priced} with receipt prices`:''}`;};
  const picked=data.groceries.filter(g=>g.selected);
  const listGroups=groupByStore(picked,data.prefs).filter(group=>group.items.length>0);
  const total=knownSum(picked);
  const pricedCount=picked.filter(g=>knownCost(g)!==undefined).length;
  const checkedPicked=picked.filter(item=>item.checked);
  // A trip recorded without a receipt still needs a figure for Spending; that one stays a rough estimate.
  const roughCheckedTotal=checkedPicked.reduce((sum,item)=>sum+costOf(item),0);
  const receiptInvalid=receiptTotal.trim()!==''&&(!Number.isFinite(Number(receiptTotal))||Number(receiptTotal)<0);
  const update=(id:string,patch:Partial<GroceryChoice>)=>setData({...data,groceries:data.groceries.map(g=>g.id===id?{...g,...patch}:g)});
  const openDeck=(store:string)=>{setDeckStore(store);setMode('choose');};
  const quickAdd=(text:string,store:string)=>{const result=addTypedGroceries(data,text,store);if(result.added.length)setData(result.data);return result.added;};
  // Clears this trip's list; everything stays on file for the next swipe.
  // Taking things off the list keeps them for later swipes; Undo puts them straight back.
  const [undo,setUndo]=useState<{message:string;groceries:GroceryChoice[]}|null>(null);
  useEffect(()=>{if(!undo)return;const timer=setTimeout(()=>setUndo(null),8000);return()=>clearTimeout(timer);},[undo]);
  const removeFromList=(ids:string[],message:string)=>{
    if(!ids.length)return;
    const gone=new Set(ids);
    setUndo({message,groceries:data.groceries});
    setData({...data,groceries:data.groceries.map(g=>gone.has(g.id)?{...g,selected:false,checked:false}:g)});
  };
  const undoRemove=()=>{if(!undo)return;const before=new Map(undo.groceries.map(g=>[g.id,g]));setData({...data,groceries:data.groceries.map(g=>{const old=before.get(g.id);return old?{...g,selected:old.selected,checked:old.checked}:g;})});setUndo(null);};
  // With more than one store's list going, ask which to clear.
  const [clearOpen,setClearOpen]=useState(false);
  const clearAll=()=>{setClearOpen(false);removeFromList(data.groceries.filter(g=>g.selected).map(g=>g.id),'Cleared every list.');};
  const startOver=()=>{if(listGroups.length>1)setClearOpen(true);else clearAll();};
  const applySwap=(id:string)=>{
    const item=data.groceries.find(g=>g.id===id);
    if(!item?.cheaperAlternative)return;
    setData({...data,groceries:data.groceries.map(g=>g.id===id?swapToCheaper(g):g)});
  };
  const saveCustomGrocery=()=>{const itemName=customName.trim();if(!itemName)return;setData({...data,groceries:[...data.groceries,{id:crypto.randomUUID(),name:itemName,category:customCategory,priceEstimate:Math.max(0,Number(customPrice)||0),selected:false,checked:false,store:customStore||data.prefs.store}]});setCustomName('');setCustomPrice('3.99');setCustomStore('');setCustomCategory('Household');setCustomOpen(false);};
  const suggestPantryMeals=()=>{
    setPantrySuggestError('');
    setPantrySuggestions([]);
    const items=foodPantry.map(item=>item.name);
    pantrySuggest.mutate({data:{
      pantryItems:items,
      dietaryNotes:`Prioritize groceries already in the pantry, especially leftovers and half-used items. Build each meal idea around at least one of: ${items.slice(0,8).join(', ')}.`,
    }},{onSuccess:results=>{
      const matches=(ingredients:string[])=>ingredients.filter(ingredient=>items.some(name=>ingredientsMatch(ingredient,name))).length;
      const relevant=[...results].sort((a,b)=>matches(b.ingredients)-matches(a.ingredients)).filter(meal=>matches(meal.ingredients)>0);
      if(!relevant.length){setPantrySuggestError('Those ideas missed the groceries in your pantry. Try once more for a closer fit.');return;}
      setPantrySuggestions(relevant.slice(0,3));
    },onError:()=>setPantrySuggestError('Meal ideas are taking a little break. Try again in a moment.')});
  };
  const planPantrySuggestion=(suggestion:MealSuggestion)=>{
    const openDate=Array.from({length:7},(_,offset)=>addDays(thisWeek,offset)).find(date=>!data.mealPlan[date]);
    if(!openDate){setPantrySuggestError('This week’s dinner spots are full. Remove a planned dinner in Meals before adding another idea.');return;}
    const meal:Meal={id:crypto.randomUUID(),name:suggestion.name,category:suggestion.category as MealCategory,description:suggestion.summary,ingredients:suggestion.ingredients,prepMinutes:suggestion.prepMinutes};
    setData({...data,meals:[...data.meals,meal],mealPlan:{...data.mealPlan,[openDate]:meal}});
    setPantrySuggestions(pantrySuggestions.filter(item=>item.name!==suggestion.name));
    setPantrySuggestError('');
  };
  const toggleChecked=(id:string)=>update(id,{checked:!data.groceries.find(g=>g.id===id)?.checked});
  const listComplete=picked.length>0&&picked.every(g=>g.checked);
  const overBudget=total>data.prefs.weeklyBudget;
  const underBudget=picked.length>0&&pricedCount===picked.length&&!overBudget;
  const updatePrefs=(patch:Partial<Prefs>)=>setData({...data,prefs:{...data.prefs,...patch}});
  const finishShopping=()=>{
    if(checkedPicked.length===0)return;
    const today=localDateKey();
    const purchasedItems:PurchasedItem[]=checkedPicked.map(g=>{
      const itemCategory=(['Produce','Dairy','Pantry','Protein','Bakery','Household','Other'].includes(g.category)?g.category:categoryGuess(g.name)) as Category;
      const need=needFor(g);
      const quantity=need.noMealUses||need.buyQuantity===null||need.buyQuantity<=0?'1':need.buyQuantityLabel;
      return {id:crypto.randomUUID(),name:g.name,category:itemCategory,quantity,store:storeOf(g,data.prefs),estimatedPrice:costOf(g),iconKey:iconKeyFor(g.name)};
    });
    const actual=receiptTotal.trim()===''?undefined:Number(receiptTotal);
    const event:PurchaseEvent={id:crypto.randomUUID(),purchasedAt:today,items:purchasedItems,estimatedTotal:roughCheckedTotal,weeklyBudget:data.prefs.weeklyBudget,source:'weekly-list',...(actual!==undefined&&Number.isFinite(actual)&&actual>=0?{actualTotal:actual}:{})};
    const newCheaperSwaps:CheaperSwapEvent[]=checkedPicked
      .filter(isLoggableSwap)
      .map(item=>({
        id:crypto.randomUUID(),
        itemName:item.name,
        swappedAt:today,
        fromPrice:priceFor(item.originalPriceEstimate!,item.store),
        toPrice:priceFor(item.priceEstimate,item.store),
        store:storeOf(item,data.prefs),
        isEstimate:true,
        isDemo:item.isDemo,
      }));
    const pantryAdditions:PantryItem[]=purchasedItems.map(item=>{
      const itemCategory=item.category as Category;
      return {id:crypto.randomUUID(),name:item.name,category:itemCategory,quantity:item.quantity,iconKey:item.iconKey,estimatedCost:item.estimatedPrice,...initialFreshness({name:item.name,category:itemCategory},today)};
    });
    const purchasedIds=new Set(checkedPicked.map(item=>item.id));
    setData({
      ...data,
      purchases:[...data.purchases,event],
      pantry:[...data.pantry,...pantryAdditions],
      cheaperSwaps:[...data.cheaperSwaps,...newCheaperSwaps],
      // Clear swap markers once bought so a later trip doesn't log the same swap again.
      // Unchecked items stay on the list for the next trip.
      groceries:data.groceries.map(item=>purchasedIds.has(item.id)?{...item,selected:false,checked:false,purchasedAt:today,originalName:undefined,originalPriceEstimate:undefined}:item),
    });
    setFinishShoppingOpen(false);
    setReceiptTotal('');
  };
  // One compact row: check, name, one line of detail, price. A cheaper swap sits under it.
  const groceryRow=(g:GroceryChoice)=>{const need=needFor(g);const fromReceipt=Boolean(receiptPrice(g.name));return <div key={g.id} data-testid={`row-grocery-${g.id}`} className={`px-3 py-2.5 transition ${g.checked?'bg-muted/50 opacity-65':''}`}>
    <div className="flex items-start gap-3">
    <button onClick={()=>toggleChecked(g.id)} aria-label={g.checked?`Uncheck ${g.name}`:`Check ${g.name}`} data-testid={`checkbox-grocery-${g.id}`} className={`mt-0.5 grid h-6 w-6 shrink-0 place-items-center rounded-full border ${g.checked?'border-primary bg-primary text-primary-foreground':'border-border bg-background text-transparent'}`}><Check size={13}/></button>
    <div className="min-w-0 flex-1"><EditableName value={g.name} onSave={name=>update(g.id,{name})} className={`text-[15px] font-semibold leading-snug ${g.checked?'line-through':''}`} testId={`name-grocery-${g.id}`}/><div className="mt-0.5 flex flex-wrap items-center gap-x-1.5 text-[11px] text-muted-foreground">{!need.noMealUses&&<><span data-testid={`text-grocery-need-${g.id}`}>{need.quantityLabel} · {need.usageLabel}</span><span aria-hidden="true">·</span></>}<label className="inline-flex items-center">at&nbsp;<select value={storeOf(g,data.prefs)} onChange={e=>update(g.id,{store:e.target.value})} className="max-w-[140px] rounded-md bg-transparent py-0.5 font-semibold text-primary" aria-label={`Store for ${g.name}`} data-testid={`select-store-${g.id}`}>{storeOptionsFor(data.prefs,storeOf(g,data.prefs)).map(name=><option key={name} value={name}>{name}</option>)}</select></label></div></div>
    <span className="mt-0.5 inline-flex shrink-0 items-center gap-0.5 text-[13px] font-semibold tabular-nums" title="From your last receipt" data-testid={`text-grocery-price-${g.id}`}>{fromReceipt&&<><Check size={11} className="text-sunset-ocean" aria-label="from your receipts"/>${knownCost(g)!.toFixed(2)}</>}</span>
    <button onClick={()=>removeFromList([g.id],`${g.name} is off the list.`)} aria-label={`Remove ${g.name} from list`} className="-mr-1.5 -mt-1 grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive" data-testid={`button-remove-grocery-${g.id}`}><X size={15}/></button>
    </div>
    {g.cheaperAlternative&&<button onClick={()=>applySwap(g.id)} className="ml-9 mt-2 flex items-center gap-1.5 rounded-full bg-warning-soft px-3 py-1.5 text-left font-semibold leading-snug text-warning hover:bg-warning-soft/70" data-testid={`button-swap-${g.id}`}><ArrowDown size={13} className="shrink-0"/><span className="text-[12px]">Swap for {g.cheaperAlternative}</span></button>}
  </div>;};
  return <div>
    {clearOpen&&<Modal title="Which list?" onClose={()=>setClearOpen(false)}><div className="space-y-2" data-testid="sheet-clear-list">
      <p className="text-[13px] text-muted-foreground">Clearing takes things off this week’s list. They stay on the store’s list for next time.</p>
      {listGroups.map(({store,items})=><button key={store} type="button" onClick={()=>{setClearOpen(false);removeFromList(items.map(g=>g.id),`Cleared the ${store} list.`);}} className="flex min-h-12 w-full items-center justify-between rounded-2xl border border-border bg-card px-4 text-left font-semibold" data-testid={`button-clear-choice-${store.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`}><span className="text-[15px]">{store}</span><span className="text-[12px] text-muted-foreground">{items.length} {items.length===1?'item':'items'}</span></button>)}
      <button type="button" onClick={clearAll} className="flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-destructive/10 font-semibold text-destructive" data-testid="button-clear-choice-all"><Trash2 size={15}/><span className="text-[14px]">All {listGroups.length} lists</span></button>
    </div></Modal>}
    {undo&&<BodyPortal><div role="status" className="fixed inset-x-3 bottom-[calc(88px+env(safe-area-inset-bottom))] z-[55] mx-auto flex max-w-[460px] items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3 text-[12px] font-semibold shadow-lg md:bottom-6" data-testid="toast-list-undo"><span className="min-w-0">{undo.message}</span><button onClick={undoRemove} className="shrink-0 rounded-full bg-secondary px-3.5 py-1.5 text-[11px] font-bold text-primary" data-testid="button-undo-list">Undo</button></div></BodyPortal>}
    <div className="mb-8 flex flex-col justify-between gap-4 md:flex-row md:items-end"><div><h1 className="serif text-[40px] leading-[1.08] tracking-[-.04em] md:text-[52px]">The weekly<br className="md:hidden"/> shop.</h1><p className="mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">Swipe through each store’s list, and you’ve got a list ready for the market.</p></div><div className="flex flex-wrap gap-2 self-start md:self-auto"><button onClick={onScanReceipt} className="flex h-11 items-center justify-center gap-2 rounded-full border border-border bg-card px-4 text-xs font-semibold text-primary" data-testid="button-shop-scan-receipt"><ReceiptText size={15}/> Scan a receipt</button><button onClick={()=>setListImportOpen(true)} className="flex h-11 items-center justify-center gap-2 rounded-full border border-border bg-card px-4 text-xs font-semibold text-primary" data-testid="button-shop-paste-list"><ClipboardList size={15}/> Paste a list</button><button onClick={()=>setCustomOpen(true)} className="flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-4 text-xs font-semibold text-primary-foreground" data-testid="button-add-custom-grocery"><Plus size={15}/> Add your own</button><button onClick={startOver} disabled={!picked.length} className="flex h-11 items-center justify-center gap-2 rounded-full border border-border bg-card px-4 text-xs font-semibold text-muted-foreground hover:text-primary disabled:opacity-50" data-testid="button-reset-shop"><Trash2 size={15}/> Clear the list</button></div></div>
    <div className="mb-7"><PantryFirstPanel items={foodPantry} plannedDinnerCount={plannedMeals.length} suggestions={pantrySuggestions} pending={pantrySuggest.isPending} error={pantrySuggestError || null} onSuggest={suggestPantryMeals} onPlanSuggestion={planPantrySuggestion}/></div>
    <div className="mb-7 grid gap-3 md:grid-cols-[1fr_1.3fr]">
      <StoresPanel prefs={data.prefs} onChange={(list,main,roles)=>setData({...data,prefs:prefsForStores(data.prefs,list,main,roles)})}/>
      <section className={`celebrate rounded-[22px] p-5 ${underBudget?'is-celebrating bg-success-soft':overBudget?'bg-error-soft':'bg-card border border-border/70'}`}><div className="flex items-center justify-between"><div><div className="flex items-center gap-2 text-primary"><CircleDollarSign size={17}/><span className="text-[10px] font-bold uppercase tracking-[.16em]">Weekly comfort zone</span></div><p className="serif mt-2 text-[26px]">${total.toFixed(2)} <span className="font-sans text-sm text-muted-foreground">of ${data.prefs.weeklyBudget.toFixed(0)}</span></p></div><div className="text-right"><span className="text-[10px] text-muted-foreground">{pricedCount<picked.length?'From receipts so far':'List total'}</span><p className={`text-sm font-bold ${total>data.prefs.weeklyBudget?'text-destructive':'text-success'}`}>{total>data.prefs.weeklyBudget?`$${(total-data.prefs.weeklyBudget).toFixed(2)} over`:`$${(data.prefs.weeklyBudget-total).toFixed(2)} left`}</p></div></div><input type="range" min="35" max="250" step="5" value={data.prefs.weeklyBudget} onChange={e=>updatePrefs({weeklyBudget:Number(e.target.value)})} className="mt-4 w-full accent-sunset-coral" aria-label="Weekly budget" data-testid="input-weekly-budget"/><div className="mt-1 flex justify-between text-[9px] text-muted-foreground"><span>$35</span><span>$250</span></div><p className="mt-2 text-[10px] text-muted-foreground">Illustrative estimate only · not live store pricing</p></section>
    </div>
    {listGroups.length>0&&<div className="mb-4 grid gap-2 sm:grid-cols-2">{listGroups.map(({store,items})=><div key={store} className="flex items-center justify-between rounded-2xl border border-border/70 bg-card px-4 py-3"><span className="text-xs font-semibold text-muted-foreground">{store} · {items.length} {items.length===1?'item':'items'}</span><span className="text-sm font-bold">{items.some(g=>knownCost(g)!==undefined)?`$${knownSum(items).toFixed(2)}`:''}</span></div>)}</div>}
    {mode==='choose'&&<GroceryDeck key={deckStore} data={data} setData={setData} store={deckStore} onStoreChange={setDeckStore} onSeeList={()=>setMode('review')}/>}
    {mode==='review'&&<section className="rounded-[28px] border border-border/70 bg-card p-5 soft-shadow md:p-8" data-testid="panel-grocery-list"><div className="mb-6 flex flex-col justify-between gap-3 sm:flex-row sm:items-end"><div><p className="text-[10px] font-bold uppercase tracking-[.17em] text-primary">A list made for you</p><h2 className="serif mt-1 text-[30px]">Market day, sorted.</h2><p className="mt-1 text-xs text-muted-foreground">{listGroups.length>1?`${listGroups.length} stores`:listGroups[0]?.store??data.prefs.store} · {picked.length} {picked.length===1?'thing':'things'} to pick up</p></div><button onClick={()=>openDeck(firstDeckStore(data))} className="flex items-center gap-2 self-start rounded-full bg-secondary px-4 py-2 text-xs font-semibold text-primary" data-testid="button-make-more-choices"><ArrowLeft size={14}/> Swipe a store’s list</button></div>
      <div className="mb-5"><QuickAdd store={data.prefs.store} stores={stores} onAdd={quickAdd} testId="quick-add-list"/></div>
      {picked.length? <>
         {listComplete&&<div className="celebrate is-celebrating mb-4 rounded-2xl border border-success bg-success-soft px-4 py-3" data-testid="status-list-complete"><p className="text-sm font-bold text-success">Basket ready — every little thing is checked off.</p><p className="mt-1 text-xs text-muted-foreground">That’s one tidy trip to the shops.</p></div>}
         {total>data.prefs.weeklyBudget&&<div className="mb-4 rounded-2xl bg-error-soft px-4 py-3 text-sm text-destructive">You’re ${((total-data.prefs.weeklyBudget)).toFixed(2)} over your target. Lower-cost swaps below will keep your list flexible.</div>}
        <div className="space-y-6">{listGroups.map(({store,items})=><div key={store} data-testid={`group-store-${store.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`}>
          <div className="mb-2 flex items-center justify-between gap-3"><div className="min-w-0"><h3 className="serif truncate text-[21px] leading-tight">{store}</h3><p className="text-[11px] text-muted-foreground">{items.filter(g=>g.checked).length} of {items.length} in the basket · {priceLine(items)}</p></div><div className="flex shrink-0 items-center gap-1"><button onClick={()=>removeFromList(items.map(g=>g.id),`Cleared the ${store} list.`)} aria-label={`Clear the ${store} list`} className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-destructive/10 hover:text-destructive" data-testid={`button-clear-store-${store.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`}><Trash2 size={15}/></button></div></div>
          <div className="divide-y divide-border/60 overflow-hidden rounded-2xl border border-border/60">{items.map(groceryRow)}</div>
          <div className="mt-2"><QuickAdd store={store} onAdd={quickAdd} testId={`quick-add-${store.toLowerCase().replace(/[^a-z0-9]+/g,'-')}`}/></div>
        </div>)}</div>
          <div className="mt-6 border-t border-border/70 pt-5"><div className="flex items-end justify-between"><div><p className="text-xs text-muted-foreground">{pricedCount===picked.length?'Every price is from your receipts':`${pricedCount} of ${picked.length} priced from your receipts · scan a receipt to fill in the rest`}</p><p className="serif mt-1 text-2xl">{pricedCount===picked.length?'Total':'Known so far'}</p></div><p className="serif text-[32px]">{pricedCount?`$${total.toFixed(2)}`:'—'}</p></div><div className={`celebrate mt-3 rounded-2xl px-4 py-3 text-xs ${underBudget?'is-celebrating bg-success-soft text-success':overBudget?'bg-error-soft text-destructive':'bg-muted text-muted-foreground'}`}>{total>data.prefs.weeklyBudget?`A little over your $${data.prefs.weeklyBudget} comfort zone. Try one of the lower-cost swaps above.`:pricedCount<picked.length?`Your comfort zone is $${data.prefs.weeklyBudget}. We’ll compare once your receipts have priced the list.`:`Lovely. You’re $${(data.prefs.weeklyBudget-total).toFixed(2)} under your weekly comfort zone.`}</div></div>
          {checkedPicked.length>0&&<div className="mt-5 flex flex-col gap-3 rounded-2xl bg-sunset-sun-soft p-4 sm:flex-row sm:items-center sm:justify-between"><div><p className="text-sm font-bold text-primary">{checkedPicked.length} {checkedPicked.length===1?'item':'items'} ready to record</p><p className="mt-1 text-[11px] text-muted-foreground">Recorded to your pantry and weekly recap.</p></div><button onClick={()=>{setReceiptTotal('');setFinishShoppingOpen(true);}} className="bouncy inline-flex h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground" data-testid="button-finish-shopping">Finish this shop <CheckCircle2 size={16}/></button></div>}
      </>:<div className="rounded-2xl border border-dashed border-border px-5 py-10 text-center"><div className="mx-auto mb-3 grid h-12 w-12 place-items-center rounded-2xl bg-secondary text-primary"><ListChecks size={22}/></div><h3 className="serif text-xl">Your list is taking a breather.</h3><p className="mt-1 text-sm text-muted-foreground">Type something above, or swipe through a store’s list.</p><button onClick={()=>openDeck(firstDeckStore(data))} className="mt-4 rounded-full bg-primary px-4 py-2 text-sm font-semibold text-primary-foreground">Swipe a store’s list</button></div>}
    </section>}
    <div className="mt-5 flex items-center gap-2 text-[11px] text-muted-foreground"><CheckCircle2 size={14} className="text-primary"/>Check things off as they make it into your basket. Your list syncs across your household’s phones.</div>
      {listImportOpen&&<ListImportFlow initialText={sharedList} initialTarget='groceries' groceries={data.groceries} pantry={data.pantry} onClose={()=>setListImportOpen(false)} stores={householdStores(data.prefs)} onSave={(target,rows,store,neededNow)=>{setData(applyListImport(data,target,rows,store,neededNow));setListImportOpen(false);if(target==='groceries')setMode('review');}}/>}
     {customOpen&&<Modal title="Add something to the deck" onClose={()=>setCustomOpen(false)}><div className="space-y-4">
      <Field label="Item name"><input autoFocus value={customName} onChange={e=>setCustomName(e.target.value)} placeholder="e.g. Dish soap or garlic" className="field" data-testid="input-custom-grocery-name"/></Field>
      <div className="grid grid-cols-2 gap-3"><Field label="Kind"><select value={customCategory} onChange={e=>setCustomCategory(e.target.value as Category)} className="field" data-testid="select-custom-grocery-category">{['Produce','Dairy','Pantry','Protein','Bakery','Household','Other'].map(option=><option key={option}>{option}</option>)}</select></Field><Field label="Estimated price"><input type="number" min="0" step="0.25" value={customPrice} onChange={e=>setCustomPrice(e.target.value)} className="field" data-testid="input-custom-grocery-price"/></Field></div>
      <Field label="Buy at"><select value={customStore||data.prefs.store} onChange={e=>setCustomStore(e.target.value)} className="field" data-testid="select-custom-grocery-store">{storeOptionsFor(data.prefs).map(name=><option key={name} value={name}>{name}</option>)}</select></Field>
      <button onClick={saveCustomGrocery} className="w-full rounded-full bg-primary py-3 font-semibold text-primary-foreground" data-testid="button-save-custom-grocery">Add to the {customStore||data.prefs.store} deck</button>
    </div></Modal>}
      {finishShoppingOpen&&<Modal title="A little shopping win" onClose={()=>setFinishShoppingOpen(false)}><div className="space-y-4"><div className="rounded-2xl bg-sunset-sun-soft p-4"><p className="text-sm font-bold">{checkedPicked.length} items added to your pantry</p><p className="mt-1 text-xs text-muted-foreground">Add the receipt total so Spending is exact. Without it, we keep a rough estimate of ${roughCheckedTotal.toFixed(2)}.</p></div><Field label="Actual receipt total (optional)"><input type="number" min="0" step="0.01" value={receiptTotal} onChange={event=>setReceiptTotal(event.target.value)} placeholder="Receipt total" className="field" data-testid="input-receipt-total"/></Field>{receiptInvalid&&<p role="alert" className="text-xs font-semibold text-destructive">Enter a receipt total of zero or more, or leave it blank.</p>}<p className="text-[11px] leading-relaxed text-muted-foreground">We’ll save the store for each item and use your current ${data.prefs.weeklyBudget.toFixed(0)} weekly budget in the recap.</p><button onClick={finishShopping} disabled={receiptInvalid} className="w-full rounded-full bg-primary py-3 font-semibold text-primary-foreground disabled:opacity-50" data-testid="button-save-purchase">Save this shopping trip</button></div></Modal>}
  </div>;
}

function RecapPage({ summary }: { summary: WeeklyRecap }) {
  const [activeCard, setActiveCard] = useState(0);
  const [shareOpen, setShareOpen] = useState(false);
  const [shareMessage, setShareMessage] = useState('');
  const shareRef = useRef<HTMLTextAreaElement>(null);
  const weekRange = `${new Date(`${summary.weekStart}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })} – ${new Date(`${summary.weekEnd}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' })}`;
  const shareText = weeklyRecapShareText(summary);
  const budgetPercent = summary.weeklyBudget > 0 ? Math.min(100, Math.round((summary.totalSpend / summary.weeklyBudget) * 100)) : 0;
  const remaining = summary.weeklyBudget - summary.totalSpend;
  const cards = [
    { label: 'Meals', title: 'Your repeat favorite', tint: 'bg-sunset-salmon/15', testId: 'recap-card-meals' },
    { label: 'Ingredients', title: 'The pantry all-stars', tint: 'bg-sunset-ocean/10', testId: 'recap-card-ingredients' },
    { label: 'Budget', title: 'A little money story', tint: 'bg-sunset-sun/35', testId: 'recap-card-spending' },
    { label: 'Freshness', title: 'Used before it went', tint: 'bg-sunset-coral/10', testId: 'recap-card-freshness' },
  ];
  const shareRecap = async () => {
    setShareMessage('');
    if (navigator.share) {
      try {
        await navigator.share({ title: 'My Cartucopia weekly recap', text: shareText });
        return;
      } catch (error) {
        if (error instanceof DOMException && error.name === 'AbortError') return;
      }
    }
    try {
      await navigator.clipboard.writeText(shareText);
      setShareMessage('Copied your recap text. It’s ready to paste.');
    } catch {
      setShareOpen(true);
      setShareMessage('Select and copy this recap text to share it.');
    }
  };
  const copyRecap = async () => {
    try {
      await navigator.clipboard.writeText(shareText);
      setShareMessage('Copied your recap text. It’s ready to paste.');
    } catch {
      shareRef.current?.focus();
      shareRef.current?.select();
      setShareMessage('The recap text is selected. Copy it to share.');
    }
  };
  useEffect(() => setActiveCard(0), [summary.weekStart]);

  return <div>
    <header className="mb-7 flex flex-col justify-between gap-4 sm:flex-row sm:items-end">
      <div><h1 className="serif text-[40px] leading-[1.08] tracking-[-.04em] md:text-[52px]">Your week,<br className="md:hidden"/> well used.</h1><p className="mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">A little kitchen story from {weekRange}, gathered one good meal at a time.</p></div>
      {summary.hasActivity&&<button onClick={shareRecap} className="bouncy inline-flex h-11 items-center justify-center gap-2 self-start rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground sm:self-auto" data-testid="button-share-recap"><Sparkles size={15}/> Share this week</button>}
    </header>
    {!summary.hasActivity ? <section className="celebrate rounded-[30px] border border-secondary bg-warning-soft px-6 py-12 text-center" data-testid="empty-recap">
      <div className="relative mx-auto mb-5 grid h-[76px] w-[76px] place-items-center rounded-[27px] bg-card text-primary"><Sparkles size={32}/><span className="absolute -right-2 -top-2 h-3 w-3 rounded-full bg-secondary"/><span className="absolute -bottom-1 -left-2 h-2.5 w-2.5 rounded-full bg-primary"/></div>
      <h2 className="serif text-2xl">Your story is just getting started.</h2><p className="mx-auto mt-2 max-w-sm text-sm leading-relaxed text-muted-foreground">As you finish a shopping trip, mark pantry food used, or tell us what you cooked, your real kitchen wins will gather here.</p>
      <Link href="/shop" className="bouncy mt-5 inline-flex rounded-full bg-primary px-5 py-3 text-sm font-semibold text-primary-foreground" data-testid="link-recap-shop">Start with this week’s shop</Link>
    </section> : <>
      <div className={`recap-slide celebrate relative min-h-[390px] overflow-hidden rounded-[30px] border border-border/70 p-6 shadow-sm transition-colors md:min-h-[430px] md:p-10 ${cards[activeCard].tint}`} key={cards[activeCard].testId} data-testid={cards[activeCard].testId}>
        <div className="absolute -right-10 -top-16 h-48 w-48 rounded-full border-[26px] border-white/40 md:h-64 md:w-64"/>
        <div className="relative flex items-center justify-between gap-4"><span className="rounded-full bg-white/80 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.15em] text-primary">{cards[activeCard].label} · {activeCard+1} of {cards.length}</span><Sparkles className="text-primary/70" size={21}/></div>
        <div className="relative mt-8 max-w-2xl" aria-live="polite">
          {activeCard===0&&<section data-testid="section-recap-meals"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-primary">The meal you made most</p><h2 className="serif mt-2 text-[32px] leading-tight md:text-[43px]">{summary.topMeals[0]?.name ?? 'A fresh start'}</h2>{summary.topMeals[0]?<p className="mt-2 text-sm text-muted-foreground">Made {summary.topMeals[0].count} {summary.topMeals[0].count===1?'time':'times'} this week.</p>:<p className="mt-2 text-sm text-muted-foreground">Mark a planned meal as made, and your favorite will show up here.</p>}<div className="mt-7 space-y-2">{summary.topMeals.slice(0,3).map((meal,index)=><div key={`${meal.name}-${index}`} className="flex items-center gap-3 rounded-2xl bg-card/75 px-4 py-3"><span className="grid h-9 w-9 place-items-center rounded-xl bg-sunset-salmon/10 text-primary"><ChefHat size={17}/></span><span className="flex-1 text-sm font-semibold">{meal.name}</span><span className="text-xs font-semibold text-muted-foreground">{meal.count}×</span></div>)}</div></section>}
          {activeCard===1&&<section data-testid="section-recap-ingredients"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-primary">{summary.ingredientSource==='meals'?'From meals you marked made':'From pantry items you marked used'}</p><h2 className="serif mt-2 text-[32px] leading-tight md:text-[43px]">{summary.topIngredients[0]?.name ?? 'Your pantry stars'}</h2>{summary.topIngredients.length?<div className="mt-7 flex flex-wrap gap-2">{summary.topIngredients.map((item,index)=><span key={`${item.name}-${index}`} className="rounded-full bg-white/80 px-4 py-2.5 text-sm font-semibold text-foreground">{item.name}<span className="ml-2 text-primary">{item.count}×</span></span>)}</div>:<p className="mt-2 text-sm text-muted-foreground">Mark a meal made or a pantry item used to start your ingredient list.</p>}</section>}
          {activeCard===2&&<section data-testid="section-recap-spend"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-primary">Shopping against your weekly budget</p><h2 className="serif mt-2 text-[32px] leading-tight md:text-[43px]">${summary.totalSpend.toFixed(2)} <span className="font-sans text-base text-muted-foreground">of ${summary.weeklyBudget.toFixed(2)}</span></h2>{summary.purchaseCount? <><div className="mt-5 h-3 overflow-hidden rounded-full bg-card/80"><div className="h-full rounded-full bg-primary transition-all duration-700" style={{width:`${budgetPercent}%`}}/></div><p className={`mt-3 text-sm font-semibold ${remaining>=0?'text-success':'text-destructive'}`}>{remaining>=0?`$${remaining.toFixed(2)} left in your target`:`$${Math.abs(remaining).toFixed(2)} over your target`}</p><div className="mt-6 grid gap-3 sm:grid-cols-2">{summary.actualPurchaseCount>0&&<div className="rounded-2xl bg-card/80 p-4"><p className="text-[11px] font-semibold text-muted-foreground">Receipt totals</p><p className="serif mt-1 text-2xl">${summary.actualSpend.toFixed(2)}</p></div>}{summary.estimatedPurchaseCount>0&&<div className="rounded-2xl bg-card/70 p-4"><p className="text-[11px] font-semibold text-muted-foreground">Estimated trips</p><p className="serif mt-1 text-2xl">${summary.estimatedSpend.toFixed(2)}</p></div>}</div><p className="mt-4 text-[10px] text-muted-foreground">Trip estimates are separate from receipt totals. Store prices are not live.</p></>:<p className="mt-2 text-sm text-muted-foreground">Finish a shopping trip to see how the week’s spending compares.</p>}</section>}
          {activeCard===3&&<section data-testid="section-recap-freshness"><p className="text-[10px] font-bold uppercase tracking-[.16em] text-success">A little less waste</p><h2 className="serif mt-2 text-[32px] leading-tight md:text-[43px]">{summary.rescuedItems} {summary.rescuedItems===1?'food item':'food items'} rescued</h2><p className="mt-2 max-w-lg text-sm leading-relaxed text-muted-foreground">Food marked used on or before its estimated freshness date. Dates are approximate planning reminders, not food-safety guidance.</p>{summary.noWasteWeek&&<div className="celebrate is-celebrating mt-5 rounded-2xl border border-success bg-success-soft px-4 py-3" data-testid="status-no-waste-week"><p className="text-sm font-bold text-success">No tossed food logged this week. That’s worth celebrating.</p><p className="mt-1 text-xs text-muted-foreground">{summary.noWasteStreak>1?`${summary.noWasteStreak} active weeks in a row with no tosses logged.`:'Every little use-it-up win counts.'}</p></div>}<div className="mt-6 grid gap-3 sm:grid-cols-2"><div className="rounded-2xl bg-card/80 px-5 py-4"><p className="serif text-3xl">{summary.rescuedItems}</p><p className="text-[11px] text-muted-foreground">used before estimate</p></div><div className="rounded-2xl bg-card/65 px-5 py-4"><p className="serif text-3xl">${summary.rescuedCost.toFixed(2)}</p><p className="text-[11px] text-muted-foreground">estimated value rescued</p></div><div className="rounded-2xl bg-card/75 px-5 py-4"><p className="serif text-3xl">{summary.tossedItems}</p><p className="text-[11px] text-muted-foreground">tosses logged · ${summary.wastedCost.toFixed(2)} estimated</p></div><div className="rounded-2xl bg-card/75 px-5 py-4"><p className="serif text-3xl">${summary.moneySaved.toFixed(2)}</p><p className="text-[11px] text-muted-foreground">saved by skipping pantry duplicates</p></div></div>{summary.tossedItems>0&&<p className="mt-4 text-xs leading-relaxed text-muted-foreground">This is a helpful snapshot, not a score. It can guide next week’s list toward what you’ll use.</p>}</section>}
        </div>
      </div>
      <div className="mt-5 flex items-center justify-between gap-3">
        <button onClick={()=>setActiveCard((activeCard+cards.length-1)%cards.length)} aria-label="Previous recap card" className="grid h-11 w-11 place-items-center rounded-full border border-border bg-card text-primary hover:bg-secondary" data-testid="button-recap-previous"><ArrowLeft size={17}/></button>
        <div className="flex items-center gap-2" role="tablist" aria-label="Weekly recap cards">{cards.map((card,index)=><button key={card.label} onClick={()=>setActiveCard(index)} role="tab" aria-selected={activeCard===index} aria-label={`Show ${card.label.toLowerCase()} recap`} className={`h-2.5 rounded-full transition-all ${activeCard===index?'w-8 bg-primary':'w-2.5 bg-border hover:bg-accent'}`} data-testid={`button-recap-card-${card.label.toLowerCase()}`}/>)}</div>
        <button onClick={()=>setActiveCard((activeCard+1)%cards.length)} aria-label="Next recap card" className="grid h-11 w-11 place-items-center rounded-full bg-primary text-primary-foreground hover:scale-105" data-testid="button-recap-next"><ArrowRight size={17}/></button>
      </div>
      {shareOpen&&<section className="mt-5 rounded-2xl border border-border bg-card p-4" data-testid="section-recap-share"><div className="mb-2 flex items-center justify-between gap-3"><p className="text-sm font-semibold">Your shareable recap</p><button onClick={()=>setShareOpen(false)} aria-label="Close share text" className="rounded-full p-1 text-muted-foreground hover:bg-muted"><X size={15}/></button></div><textarea ref={shareRef} readOnly value={shareText} className="field min-h-[120px] resize-y" data-testid="textarea-recap-share"/><button onClick={copyRecap} className="mt-3 rounded-full bg-primary px-4 py-2 text-xs font-semibold text-primary-foreground" data-testid="button-copy-recap">Copy recap</button></section>}
      {shareMessage&&<p role="status" className="mt-3 text-center text-xs font-semibold text-primary">{shareMessage}</p>}
    </>}
  </div>;
}

function Modal({title,onClose,children}:{title:string;onClose:()=>void;children:ReactNode}){
  return <BottomSheet title={title} onClose={onClose}>{children}</BottomSheet>;
}
function Field({label,children}:{label:string;children:ReactNode}){return <label className="block"><span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[.12em] text-muted-foreground">{label}</span>{children}</label>}
function RoutedErrorBoundary({children}:{children:ReactNode}){const [location]=useLocation();return <ErrorBoundary resetKey={location}>{children}</ErrorBoundary>}
function AccessLoading({ label = 'Checking your shared kitchen…' }: { label?: string }) {
  return <main className="grid min-h-[100dvh] place-items-center bg-background px-5" data-testid="status-household-loading"><div className="max-w-sm text-center"><div className="mx-auto mb-4 h-12 w-12 animate-pulse rounded-[18px] bg-secondary"/><p className="serif text-2xl text-foreground">Cartucopia</p><p className="mt-2 text-sm text-muted-foreground">{label}</p></div></main>;
}
function AccessError({ user, message, onRetry, onSignOut }: { user: AuthUser | null; message: string; onRetry: () => void; onSignOut: () => void }) {
  return <main className="grid min-h-[100dvh] place-items-center bg-background px-5"><section className="w-full max-w-md rounded-[28px] border border-border bg-card p-6 text-center shadow-xl"><div className="mx-auto mb-4 grid h-12 w-12 place-items-center rounded-2xl bg-error-soft text-destructive"><CircleAlert size={22}/></div><h1 className="serif text-2xl text-foreground">Your kitchen is still here.</h1><p role="alert" className="mt-2 text-sm leading-relaxed text-muted-foreground" data-testid="status-household-load-error">{message}</p><div className="mt-5 flex flex-wrap justify-center gap-2"><button onClick={onRetry} className="rounded-full bg-primary px-5 py-2.5 text-sm font-semibold text-primary-foreground" data-testid="button-retry-household-load">Try again</button>{user&&<button onClick={onSignOut} className="rounded-full border border-border px-5 py-2.5 text-sm font-semibold text-muted-foreground" data-testid="button-household-error-sign-out">Sign out</button>}</div></section></main>;
}
export function KitchenShell(){
  const auth = useAuth();
  const queryClient = useQueryClient();
  const householdQuery = useGetHousehold({
    query: { enabled: auth.isAuthenticated, queryKey: getGetHouseholdQueryKey() },
  });
  const household = householdQuery.data?.household ?? null;
  const stateQuery = useGetHouseholdState({
    query: {
      enabled: auth.isAuthenticated && !!household,
      queryKey: getGetHouseholdStateQueryKey(),
      refetchInterval: 5_000,
      refetchOnWindowFocus: true,
    },
  });
  const createHouseholdMutation = useCreateHousehold();
  const joinHouseholdMutation = useJoinHousehold();
  const createInviteMutation = useCreateHouseholdInvite();
  const updateStateMutation = useUpdateHouseholdState();
  const [data,setDataState]=useState<AppData>(emptyAppData);
  const [householdName,setHouseholdName]=useState('Our Kitchen');
  const [inviteCode,setInviteCode]=useState(()=>{
    try {
      const fromUrl = new URLSearchParams(window.location.search).get('invite') ?? '';
      return fromUrl || sessionStorage.getItem(`${STORAGE}:pending-invite`) || '';
    } catch { return ''; }
  });
  const [accessError,setAccessError]=useState<string|null>(null);
  const [accessNotice,setAccessNotice]=useState<HouseholdAccessNotice>(null);
  const [pendingAction,setPendingAction]=useState<HouseholdPendingAction>(null);
  const [inviteUrl,setInviteUrl]=useState('');
  const [inviteExpiresAt,setInviteExpiresAt]=useState('');
  const [inviteError,setInviteError]=useState('');
  const [inviteNotice,setInviteNotice]=useState('');
  const [copiedInvite,setCopiedInvite]=useState(false);
  const [localChoiceVersion,setLocalChoiceVersion]=useState(0);
  const [isHydrated,setIsHydrated]=useState(false);
  const [pendingLevelCelebration,setPendingLevelCelebration]=useState(false);
  const [syncError,setSyncError]=useState('');
  const [syncConflict,setSyncConflict]=useState(false);
  const [remoteState,setRemoteState]=useState<HouseholdStateData|null>(null);
  const [syncCycle,setSyncCycle]=useState(0);
  const dataRef=useRef(data);
  const lastHouseholdLevelRef=useRef<{householdId:string;level:number}|null>(null);
  const revisionRef=useRef(0);
  const localBaseRevisionRef=useRef(0);
  const hydratedRef=useRef(false);
  const dirtyRef=useRef(false);
  const appliedHouseholdRef=useRef<string|null>(null);
  const userId=auth.user?.id ?? '';
  const householdLevel=useMemo(()=>calculateHouseholdLevelProgress({
    purchases:data.purchases,
    overbuyAvoided:data.overbuyAvoided,
    foodUses:data.foodUses,
  }),[data.purchases,data.overbuyAvoided,data.foodUses]);
  const onLevelCelebrationEnd=useCallback(()=>setPendingLevelCelebration(false),[]);
  useEffect(()=>{
    if(!isHydrated||!household)return;
    const previous=lastHouseholdLevelRef.current;
    if(!previous||previous.householdId!==household.id){
      lastHouseholdLevelRef.current={householdId:household.id,level:householdLevel.level};
      setPendingLevelCelebration(false);
      return;
    }
    if(householdLevel.level>previous.level){
      setPendingLevelCelebration(true);
      const next=withCelebrations(dataRef.current,[{key:`level-up:${householdLevel.level}`,kind:'level-up',scale:'big',message:`Level ${householdLevel.level} · ${householdLevel.levelName}. Your kitchen leveled up together!`}]);
      if(next!==dataRef.current)updateAppData(next);
    }
    lastHouseholdLevelRef.current={householdId:household.id,level:householdLevel.level};
  },[household?.id,householdLevel.level,isHydrated]);
  const localData=useMemo(()=>userId?readDeviceDataFor(userId):null,[userId]);
  const localSyncStatus=useMemo(()=>userId?readLocalSyncStatus(userId):null,[userId]);
  const stateSnapshot=stateQuery.data;
  const hasLocalData=hasImportableData(localData);
  const hasPendingLocalChanges=!!household&&localSyncStatus?.householdId===household.id&&localSyncStatus.dirty&&!!localData;
  const localCounts=localData?localImportCounts(localData):null;
  const reviewKey=userId&&household?`${HOUSEHOLD_REVIEW_STORAGE}:${userId}:${household.id}`:'';
  const reviewedLocalData=useMemo(()=>{
    if(!reviewKey)return false;
    try { return localStorage.getItem(reviewKey)==='1'; } catch { return false; }
  },[reviewKey,localChoiceVersion]);
  const hasNewLocalData=useMemo(()=>{
    if(!hasLocalData||!stateSnapshot?.initialized||!hasHouseholdStateShape(stateSnapshot.data))return false;
    const merged=mergeHouseholdState(localData,stateSnapshot.data);
    const shared=stateSnapshot.data;
    const listKeys=['pantry','meals','groceries','purchases','foodUses','mealsMade','overbuyAvoided'];
    if(listKeys.some(key=>Array.isArray(merged[key])&&Array.isArray(shared[key])&&(merged[key] as unknown[]).length>(shared[key] as unknown[]).length))return true;
    return Object.keys(merged.mealPlan as Record<string,unknown>).length>Object.keys((shared.mealPlan as Record<string,unknown>)??{}).length;
  },[hasLocalData,localData,stateSnapshot]);
  const needsLocalImport=hasNewLocalData&&!reviewedLocalData&&!hasPendingLocalChanges;

  useEffect(()=>{
    try {
      const fromUrl=new URLSearchParams(window.location.search).get('invite');
      if(fromUrl)sessionStorage.setItem(`${STORAGE}:pending-invite`,fromUrl);
    } catch { /* invite code can still be entered manually */ }
  },[]);

  const updateAppData=useCallback((next:AppData)=>{
    dataRef.current=next;
    setDataState(next);
    if(hydratedRef.current){
      if(!dirtyRef.current)localBaseRevisionRef.current=revisionRef.current;
      dirtyRef.current=true;
    }
  },[]);
  const receiptFlowRef=useRef<ReceiptScanFlowHandle>(null);
  const openReceiptScan=useCallback(()=>receiptFlowRef.current?.open(),[]);
  const saveReceipt=useCallback((review:ReceiptReview)=>{
    const current=dataRef.current;
    const {state,summary}=applyReceipt(
      {pantry:current.pantry,purchases:current.purchases,priceHistory:current.priceHistory},
      review,
      {describe:name=>({category:categoryGuess(name),iconKey:iconKeyFor(name)}),newId:()=>crypto.randomUUID()},
    );
    // Names someone fixed on this receipt come back already fixed next time.
    const receiptNames=learnReceiptNames(current.receiptNames??[],review.store,review.lines,new Date().toISOString());
    updateAppData({...current,...state,receiptNames});
    return summary;
  },[updateAppData]);
  const savePurchase=useCallback((purchase:PurchaseEvent,replacePurchaseId?:string)=>{
    const current=dataRef.current;
    const replaced=replacePurchaseId
      ? current.purchases.find(item=>item.id===replacePurchaseId)
      : undefined;
    const purchases=replaced
      ? current.purchases.map(item=>item.id===replacePurchaseId?{
          ...item,
          purchasedAt:purchase.purchasedAt,
          actualTotal:purchase.actualTotal,
          store:purchase.store??item.store,
          source:purchase.source??item.source,
          note:purchase.note??item.note,
        }:item)
      : [...current.purchases,purchase];
    updateAppData({...current,purchases});
  },[updateAppData]);

  const removePurchase=useCallback((purchaseId:string,alsoPantry:boolean)=>{
    const current=dataRef.current;
    const trip=current.purchases.find(item=>item.id===purchaseId);
    if(!trip)return;
    updateAppData({
      ...current,
      purchases:current.purchases.filter(item=>item.id!==purchaseId),
      pantry:alsoPantry?current.pantry.filter(item=>item.fromPurchaseId!==purchaseId):current.pantry,
    });
    // A kept receipt copy goes with its trip.
    if(trip.receiptUploadId)void deleteReceiptUpload(trip.receiptUploadId).catch(()=>{});
  },[updateAppData]);
  const [,navigate]=useLocation();
  const [celebrationsOn,setCelebrationsOn]=useState(true);
  const [setupDone,setSetupDone]=useState(true);
  useEffect(()=>{
    if(!userId)return;
    try{
      setCelebrationsOn(localStorage.getItem(`${STORAGE}:celebrations:${userId}`)!=='off');
      setSetupDone(localStorage.getItem(`${STORAGE}:setup-done:${userId}`)==='1');
    }catch{/* defaults are fine */}
  },[userId]);
  const toggleCelebrations=(on:boolean)=>{
    setCelebrationsOn(on);
    try{localStorage.setItem(`${STORAGE}:celebrations:${userId}`,on?'on':'off');}catch{/* this session still respects the choice */}
  };
  const finishSetup=()=>{
    window.scrollTo(0,0);
    setSetupDone(true);
    try{localStorage.setItem(`${STORAGE}:setup-done:${userId}`,'1');}catch{/* setup simply shows again next time */}
  };

  // Goal milestones: compare against the last progress this device saw, so loading the app never replays old milestones.
  const goalPercentRef=useRef<Record<string,number>|null>(null);
  const savingsInput=useMemo(()=>({purchases:data.purchases,foodUses:data.foodUses,cheaperSwaps:data.cheaperSwaps}),[data.purchases,data.foodUses,data.cheaperSwaps]);
  useEffect(()=>{
    if(!isHydrated)return;
    const previous=goalPercentRef.current;
    const nextPercents:Record<string,number>={};
    const events:NewCelebration[]=[];
    for(const goal of data.savingsGoals){
      const progress=savingsGoalProgress(goal,savingsInput);
      const percent=progress.reached?100:progress.percent;
      nextPercents[goal.id]=percent;
      const before=previous?.[goal.id];
      if(previous===null||before===undefined)continue;
      if(percent>=100&&before<100){
        events.push({key:`goal:${goal.id}:100`,kind:'goal-reached',scale:'big',message:`${goal.emoji??'✨'} You reached your ${goal.name} goal! Time to treat yourselves.`});
      }else{
        const crossed=crossedGoalMilestones(before,percent);
        const top=crossed[crossed.length-1];
        if(top)events.push({key:`goal:${goal.id}:${top}`,kind:'goal-milestone',scale:'medium',message:`${top}% of the way to ${goal.name}!`});
      }
    }
    goalPercentRef.current=nextPercents;
    if(events.length){
      const next=withCelebrations(dataRef.current,events);
      if(next!==dataRef.current)updateAppData(next);
    }
  },[isHydrated,data.savingsGoals,savingsInput,updateAppData]);

  // Weekly wins are keyed by week, so they fire once even when both phones notice them.
  useEffect(()=>{
    if(!isHydrated)return;
    const current=dataRef.current;
    const today=localDateKey();
    const lastWeek=addDays(mondayOf(today),-7);
    const lastRecap=buildWeeklyRecap({purchases:current.purchases,foodUses:current.foodUses,mealsMade:current.mealsMade,overbuyAvoided:current.overbuyAvoided,currentBudget:current.prefs.weeklyBudget,weekStart:lastWeek});
    const events:NewCelebration[]=[];
    if(lastRecap.noWasteWeek)events.push({key:`no-waste:${lastWeek}`,kind:'no-waste-week',scale:'big',message:'A whole week with nothing tossed. Your fridge thanks you.'});
    if(lastRecap.purchaseCount>0&&lastRecap.weeklyBudget>0&&lastRecap.totalSpend<=lastRecap.weeklyBudget)events.push({key:`under-budget:${lastWeek}`,kind:'under-budget',scale:'medium',message:`Last week’s groceries came in under budget. Nicely done.`});
    const streak=buildWasteStats({...current,today}).noWasteStreak;
    if(streak>=2&&streak>current.bestNoWasteStreak)events.push({key:`streak:${streak}`,kind:'streak-record',scale:'big',message:`${streak} weeks in a row with no food tossed. That’s your best streak yet!`});
    let next=withCelebrations(current,events);
    if(streak>next.bestNoWasteStreak)next={...next,bestNoWasteStreak:streak};
    if(next!==current)updateAppData(next);
  },[isHydrated,data.purchases,data.foodUses,data.mealsMade,data.prefs.weeklyBudget,data.bestNoWasteStreak,updateAppData]);

  const activeCelebration=useMemo(()=>{
    if(!userId)return null;
    const cutoff=Date.now()-CELEBRATION_SHOW_DAYS*86_400_000;
    return data.celebrations.find(event=>!event.seenBy.includes(userId)&&Date.parse(event.occurredAt)>=cutoff)??null;
  },[data.celebrations,userId]);
  const markCelebrationsSeen=useCallback((keys:string[])=>{
    const current=dataRef.current;
    const wanted=new Set(keys);
    updateAppData({...current,celebrations:current.celebrations.map(event=>wanted.has(event.key)&&!event.seenBy.includes(userId)?{...event,seenBy:[...event.seenBy,userId]}:event)});
  },[updateAppData,userId]);
  useEffect(()=>{
    if(celebrationsOn||!isHydrated||!userId)return;
    const unseen=data.celebrations.filter(event=>!event.seenBy.includes(userId)).map(event=>event.key);
    if(unseen.length)markCelebrationsSeen(unseen);
  },[celebrationsOn,isHydrated,userId,data.celebrations,markCelebrationsSeen]);

  const handleMatch=useCallback(({kind,weekStart,candidate}:{kind:MatchKind;weekStart:string;candidate:WeeklyPlanningCandidate})=>{
    let next=dataRef.current;
    let added=0;
    if(kind==='dinners'){
      const listed=next.groceries.filter(item=>item.selected&&!item.checked).map(item=>item.name);
      const missing=missingGroceriesForMeal(candidate.ingredients,next.pantry.map(item=>item.name),listed);
      let groceries=[...next.groceries];
      for(const name of missing){
        const existingIndex=groceries.findIndex(item=>!item.checked&&ingredientsMatch(item.name,name));
        if(existingIndex>=0){groceries[existingIndex]={...groceries[existingIndex],selected:true};added++;continue;}
        const known=starterGroceries.find(item=>ingredientsMatch(item.name,name));
        groceries=[...groceries,{id:crypto.randomUUID(),name,category:known?.category??'Pantry',priceEstimate:known?.priceEstimate??2.5,selected:true,checked:false,store:next.prefs.store}];
        added++;
      }
      next={...next,groceries};
    }
    const message=kind==='dinners'
      ? `It’s a match! ${candidate.name}${added?` · ${added} missing ${added===1?'item':'items'} added to your list`:' · you already have what it needs'}`
      : `It’s a match! ${candidate.name} is on this week’s list.`;
    next=withCelebrations(next,[{key:`match:${weekStart}:${kind}:${candidate.id}`,kind:'match',scale:'small',message}]);
    updateAppData(next);
  },[updateAppData]);

  const tryDemo=useCallback(()=>{
    const current=dataRef.current;
    if(current.demoSession)return;
    updateAppData(createDemoWeekData(current));
    navigate('/');
  },[updateAppData,navigate]);
  const removeDemo=useCallback(()=>updateAppData(removeDemoData(dataRef.current)),[updateAppData]);
  useEffect(()=>{
    if(!isHydrated)return;
    try{
      if(sessionStorage.getItem(`${STORAGE}:pending-demo`)!=='1')return;
      sessionStorage.removeItem(`${STORAGE}:pending-demo`);
    }catch{return;}
    tryDemo();
  },[isHydrated,tryDemo]);
  const [introSeen,setIntroSeen]=useState(()=>{try{return localStorage.getItem(`${STORAGE}:intro-seen`)==='1';}catch{return true;}});
  const markIntroSeen=()=>{setIntroSeen(true);try{localStorage.setItem(`${STORAGE}:intro-seen`,'1');}catch{/* intro may show again */}};

  const applyRemoteState=useCallback((snapshot:NonNullable<typeof stateSnapshot>, householdId:string)=>{
    if(!hasHouseholdStateShape(snapshot.data))return;
    // Households saved before newer features lack their fields; backfill defaults before rendering.
    const remoteData=normalizeStoredData(snapshot.data);
    if(!remoteData)return;
    dataRef.current=remoteData;
    setDataState(remoteData);
    revisionRef.current=snapshot.revision;
    localBaseRevisionRef.current=snapshot.revision;
    appliedHouseholdRef.current=householdId;
    hydratedRef.current=true;
    dirtyRef.current=false;
    setIsHydrated(true);
    setSyncConflict(false);
    setRemoteState(null);
    setSyncError('');
  },[]);

  useEffect(()=>{
    if(!household||!stateSnapshot||!stateSnapshot.initialized)return;
    if(!hasHouseholdStateShape(stateSnapshot.data)){
      setSyncError('The shared kitchen data needs attention. Retry loading or sign out and back in.');
      return;
    }
    if(appliedHouseholdRef.current!==household.id){
      if(hasPendingLocalChanges&&localData&&localSyncStatus){
        const localDataCopy=localData;
        dataRef.current=localDataCopy;
        setDataState(localDataCopy);
        revisionRef.current=stateSnapshot.revision;
        localBaseRevisionRef.current=localSyncStatus.revision;
        appliedHouseholdRef.current=household.id;
        hydratedRef.current=true;
        dirtyRef.current=true;
        setIsHydrated(true);
        if(localSyncStatus.revision!==stateSnapshot.revision){
          setRemoteState(stateSnapshot.data);
          setSyncConflict(true);
          setSyncError('This phone has unsynced changes, and the shared kitchen has also changed. Merge both copies or use the latest shared version.');
        }else{
          setSyncConflict(false);
          setSyncError('Restoring changes saved on this phone.');
        }
        return;
      }
      applyRemoteState(stateSnapshot,household.id);
      return;
    }
    if(stateSnapshot.revision>revisionRef.current){
      if(dirtyRef.current){
        setRemoteState(stateSnapshot.data);
        setSyncConflict(true);
        setSyncError('A household member updated the shared kitchen while you had changes here. Choose how to combine them.');
      }else{
        applyRemoteState(stateSnapshot,household.id);
      }
    }
  },[household?.id,stateSnapshot,applyRemoteState,hasPendingLocalChanges,localData,localSyncStatus]);

  useEffect(()=>{
    if(isHydrated&&stateQuery.isError&&!syncError){
      setSyncError('We could not refresh the shared kitchen. Changes stay on this phone until you retry.');
    }
  },[isHydrated,stateQuery.isError,syncError]);

  useEffect(()=>{
    if(!auth.isAuthenticated||!household||!isHydrated||!userId)return;
    try{
      localStorage.setItem(`${STORAGE}:${userId}`,JSON.stringify(data));
      localStorage.setItem(LEGACY_OWNER_STORAGE,userId);
      localStorage.setItem(`${LOCAL_SYNC_STORAGE}:${userId}`,JSON.stringify({
        householdId:household.id,
        revision:dirtyRef.current?localBaseRevisionRef.current:revisionRef.current,
        dirty:dirtyRef.current,
      }));
    }catch{/* server persistence remains authoritative if local storage is unavailable */}
  },[data,auth.isAuthenticated,household?.id,isHydrated,userId,syncCycle]);

  const saveSnapshot=(snapshot:AppData,expectedRevision:number,afterSave?:()=>void)=>{
    updateStateMutation.mutate({data:{data:snapshot as unknown as HouseholdStateData,expectedRevision}},{
      onSuccess:saved=>{
        revisionRef.current=saved.revision;
        localBaseRevisionRef.current=saved.revision;
        appliedHouseholdRef.current=household?.id??null;
        hydratedRef.current=true;
        setIsHydrated(true);
        setSyncError('');
        setSyncConflict(false);
        setRemoteState(null);
        const latest=dataRef.current;
        const unchanged=JSON.stringify(latest)===JSON.stringify(snapshot);
        dirtyRef.current=!unchanged;
        if(unchanged){
          dataRef.current=snapshot;
          setDataState(snapshot);
        }
        afterSave?.();
        queryClient.setQueryData(getGetHouseholdStateQueryKey(),saved);
        void queryClient.invalidateQueries({queryKey:getGetHouseholdQueryKey()});
        setSyncCycle(value=>value+1);
      },
      onError:error=>{
        const details=apiErrorDetails(error);
        setPendingAction(null);
        if(hydratedRef.current){
          setSyncError(details.status===409?'A household member saved a newer version. Load it before saving or merge your changes.':'Your latest changes are still on this phone, but did not reach the household. Retry when your connection is back.');
          if(details.status===409){
            setSyncConflict(true);
            void stateQuery.refetch();
          }
        }else{
          setAccessError(details.message);
          if(details.status===409)void stateQuery.refetch();
        }
      },
    });
  };

  useEffect(()=>{
    if(!household||!isHydrated||!dirtyRef.current||syncConflict||updateStateMutation.isPending)return;
    const timer=window.setTimeout(()=>{
      if(!dirtyRef.current)return;
      saveSnapshot(dataRef.current,revisionRef.current);
    },450);
    return ()=>window.clearTimeout(timer);
  },[data,household?.id,isHydrated,syncConflict,updateStateMutation.isPending,syncCycle]);

  const markLocalDataReviewed=()=>{
    if(!userId||!household)return;
    try{
      localStorage.setItem(`${HOUSEHOLD_REVIEW_STORAGE}:${userId}:${household.id}`,'1');
      localStorage.setItem(LEGACY_OWNER_STORAGE,userId);
    }catch{/* sharing still works if browser storage is disabled */}
    setLocalChoiceVersion(value=>value+1);
  };

  const initializeSharedData=()=>{
    setAccessError(null);
    setPendingAction('initialize-shared-data');
    const starter=emptyAppData();
    dataRef.current=starter;
    setDataState(starter);
    saveSnapshot(starter,stateSnapshot?.revision??0,()=>{
      setPendingAction(null);
      markLocalDataReviewed();
    });
  };

  const importLocalData=()=>{
    if(!localData)return;
    setAccessError(null);
    setPendingAction('import-local-data');
    const sharedData=stateSnapshot?.initialized&&hasHouseholdStateShape(stateSnapshot.data)
      ? stateSnapshot.data
      : null;
    const imported=sharedData
      ? normalizeStoredData(mergeHouseholdState(localData,sharedData)) ?? localData
      : localData;
    if(hydratedRef.current&&!dirtyRef.current)localBaseRevisionRef.current=revisionRef.current;
    dirtyRef.current=true;
    dataRef.current=imported;
    setDataState(imported);
    saveSnapshot(imported,stateSnapshot?.revision??0,()=>{
      setPendingAction(null);
      markLocalDataReviewed();
    });
  };

  const useSharedCopy=()=>{
    markLocalDataReviewed();
    setAccessError(null);
    setPendingAction(null);
  };

  const createHousehold=(name:string)=>{
    setAccessError(null);setAccessNotice(null);setPendingAction('create-household');
    createHouseholdMutation.mutate({data:{name}},{
      onSuccess:()=>{
        setPendingAction(null);
        void queryClient.invalidateQueries({queryKey:getGetHouseholdQueryKey()});
        void queryClient.invalidateQueries({queryKey:getGetHouseholdStateQueryKey()});
      },
      onError:error=>{setPendingAction(null);setAccessError(apiErrorDetails(error).message);},
    });
  };

  const joinHousehold=(code:string)=>{
    setAccessError(null);setAccessNotice(null);setPendingAction('join-household');
    try{sessionStorage.setItem(`${STORAGE}:pending-invite`,code);}catch{/* manually entered code remains in the form */}
    joinHouseholdMutation.mutate({data:{inviteCode:code}},{
      onSuccess:()=>{
        setPendingAction(null);setAccessNotice(null);setInviteCode('');
        try{sessionStorage.removeItem(`${STORAGE}:pending-invite`);}catch{/* no-op */}
        window.history.replaceState(null,'',window.location.pathname);
        void queryClient.invalidateQueries({queryKey:getGetHouseholdQueryKey()});
        void queryClient.invalidateQueries({queryKey:getGetHouseholdStateQueryKey()});
      },
      onError:error=>{
        const details=apiErrorDetails(error);
        setPendingAction(null);
        if(details.status===410){setAccessNotice('expired-invite');setAccessError(null);return;}
        if(details.status===409&&/already joined/i.test(details.message)){
          setAccessNotice('already-joined');setAccessError(null);
          void queryClient.invalidateQueries({queryKey:getGetHouseholdQueryKey()});
          return;
        }
        setAccessError(details.message);
      },
    });
  };

  const createHouseholdInvite=(email?:string)=>{
    setInviteError('');setInviteUrl('');setCopiedInvite(false);setInviteNotice('');
    const address=email?.trim()??'';
    createInviteMutation.mutate({data:address?{email:address}:{}},{
      onSuccess:invite=>{
        const url=new URL(`${webOrigin()}/`);
        url.searchParams.set('invite',invite.inviteCode);
        setInviteUrl(url.toString());setInviteExpiresAt(invite.expiresAt);
        if(!address)return;
        setInviteNotice(invite.emailStatus==='sent'
          ?`Sent to ${address}. They can join straight from the email.`
          :invite.emailStatus==='limit'
            ?'That’s a lot of emailed invites for one day. Copy the link below and send it yourself.'
            :invite.emailStatus==='unavailable'
              ?'Email invites aren’t switched on yet. Copy the link below and send it yourself.'
              :`We couldn’t email ${address} just now. Copy the link below and send it yourself.`);
      },
      onError:error=>setInviteError(apiErrorDetails(error).message),
    });
  };

  // An invite opened while already in a household: keep this one and forget the invite.
  const dismissInvite=()=>{
    setInviteCode('');
    try{sessionStorage.removeItem(`${STORAGE}:pending-invite`);}catch{/* nothing pending */}
    const params=new URLSearchParams(window.location.search);
    if(params.has('invite')){params.delete('invite');const rest=params.toString();window.history.replaceState(window.history.state,'',`${window.location.pathname}${rest?`?${rest}`:''}`);}
  };

  const copyInvite=async()=>{
    if(!inviteUrl)return;
    try{await navigator.clipboard.writeText(inviteUrl);setCopiedInvite(true);}
    catch{setInviteError('Copy is unavailable here. Select the invite link and copy it manually.');}
  };

  const [emailSignInOpen,setEmailSignInOpen]=useState(false);
  const signIn=()=>{
    setEmailSignInOpen(true);
    try{
      if(inviteCode)sessionStorage.setItem(`${STORAGE}:pending-invite`,inviteCode);
    }catch{/* invite can be entered again after sign-in */}
  };

  const retryAccess=()=>{
    if(auth.error){auth.retry();return;}
    if(householdQuery.isError||!household)void householdQuery.refetch();
    if(household)void stateQuery.refetch();
    if(updateStateMutation.isError&&dirtyRef.current){setSyncError('');setSyncCycle(value=>value+1);}
    setAccessError(null);
  };

  const reloadShared=()=>{
    const latest=stateQuery.data;
    if(!household||!latest?.initialized||!hasHouseholdStateShape(latest.data))return;
    applyRemoteState(latest,household.id);
  };

  const mergeLocalChanges=()=>{
    const latest=remoteState;
    if(!household||!latest||!hasHouseholdStateShape(latest))return;
    const merged=normalizeStoredData(mergeHouseholdStatePreferLocal(dataRef.current,latest));
    if(!merged)return;
    dataRef.current=merged;setDataState(merged);
    revisionRef.current=stateQuery.data?.revision??revisionRef.current;
    localBaseRevisionRef.current=revisionRef.current;
    dirtyRef.current=true;
    setSyncConflict(false);setRemoteState(null);setSyncError('');
    setSyncCycle(value=>value+1);
  };

  const retrySync=()=>{
    setSyncError('');
    if(dirtyRef.current)setSyncCycle(value=>value+1);
    void stateQuery.refetch();
  };

  if(auth.isLoading)return <AccessLoading label="Opening your kitchen…"/>;
  if(!auth.isAuthenticated&&!introSeen&&!inviteCode&&!auth.error){
    return <OnboardingPager
      onSignIn={()=>{markIntroSeen();signIn();}}
      onEnterDemoWeek={()=>{markIntroSeen();try{sessionStorage.setItem(`${STORAGE}:pending-demo`,'1');}catch{/* demo can be started from the pantry */}signIn();}}
      onComplete={markIntroSeen}
    />;
  }
  if(!auth.isAuthenticated){
    return <HouseholdAccessScreen mode="welcome" startWithEmailSignIn={emailSignInOpen} user={null} household={null} name={householdName} onNameChange={setHouseholdName} inviteCode={inviteCode} onInviteCodeChange={setInviteCode} invitePrefill={inviteCode} pendingAction={null} errorMessage={auth.error} onSignIn={signIn} onSignOut={()=>{}} onCreateHousehold={()=>{}} onJoinHousehold={joinHousehold} onInitializeSharedData={initializeSharedData} onImportLocalData={importLocalData} onUseSharedCopy={useSharedCopy} onRetry={retryAccess}/>;
  }
  if(householdQuery.isLoading)return <AccessLoading label="Finding your household…"/>;
  if(householdQuery.isError)return <AccessError user={auth.user} message="We couldn’t load your household. Your data has not been changed." onRetry={retryAccess} onSignOut={auth.logout}/>;
  if(!household){
    return <HouseholdAccessScreen mode="household-setup" user={auth.user} household={null} name={householdName} onNameChange={setHouseholdName} inviteCode={inviteCode} onInviteCodeChange={setInviteCode} invitePrefill={inviteCode} pendingAction={pendingAction} errorMessage={accessError} notice={accessNotice} onSignIn={signIn} onSignOut={auth.logout} onCreateHousehold={createHousehold} onJoinHousehold={joinHousehold} onInitializeSharedData={initializeSharedData} onImportLocalData={importLocalData} onUseSharedCopy={useSharedCopy} onRetry={retryAccess}/>;
  }
  if(stateQuery.isLoading)return <AccessLoading label={`Opening ${household.name}…`}/>;
  if(stateQuery.isError&&!isHydrated)return <AccessError user={auth.user} message="We couldn’t load the shared kitchen. Check your connection and try again." onRetry={retryAccess} onSignOut={auth.logout}/>;
  if(!stateSnapshot)return <AccessError user={auth.user} message="The shared kitchen did not return any data. Try again in a moment." onRetry={retryAccess} onSignOut={auth.logout}/>;
  if(!stateSnapshot.initialized){
    return <HouseholdAccessScreen mode="shared-data-setup" user={auth.user} household={household} householdState={stateSnapshot} importCounts={hasLocalData?localCounts:null} name={householdName} onNameChange={setHouseholdName} inviteCode={inviteCode} onInviteCodeChange={setInviteCode} pendingAction={pendingAction} errorMessage={accessError} onSignIn={signIn} onSignOut={auth.logout} onCreateHousehold={createHousehold} onJoinHousehold={joinHousehold} onInitializeSharedData={initializeSharedData} onImportLocalData={importLocalData} onUseSharedCopy={useSharedCopy} onRetry={retryAccess}/>;
  }
  if(needsLocalImport){
    return <HouseholdAccessScreen mode="local-import" user={auth.user} household={household} householdState={stateSnapshot} importCounts={localCounts} name={householdName} onNameChange={setHouseholdName} inviteCode={inviteCode} onInviteCodeChange={setInviteCode} pendingAction={pendingAction} errorMessage={accessError} onSignIn={signIn} onSignOut={auth.logout} onCreateHousehold={createHousehold} onJoinHousehold={joinHousehold} onInitializeSharedData={initializeSharedData} onImportLocalData={importLocalData} onUseSharedCopy={useSharedCopy} onRetry={retryAccess}/>;
  }
  if(!isHydrated)return <AccessLoading label={`Syncing ${household.name} across your devices…`}/>;

  const recap=buildWeeklyRecap({purchases:data.purchases,foodUses:data.foodUses,mealsMade:data.mealsMade,overbuyAvoided:data.overbuyAvoided,currentBudget:data.prefs.weeklyBudget});
  const hasHistory=data.purchases.some(event=>!event.isDemo)||data.foodUses.some(event=>!event.isDemo)||data.mealsMade.some(event=>!event.isDemo)||data.savingsGoals.length>0;
  const showSetup=!setupDone&&!hasHistory;
  return <RoutedErrorBoundary><AppShell household={household} user={auth.user!} inviteUrl={inviteUrl} inviteExpiresAt={inviteExpiresAt} inviteError={inviteError} inviteNotice={inviteNotice} invitePending={createInviteMutation.isPending} copiedInvite={copiedInvite} syncError={syncError} syncConflict={syncConflict} onCreateInvite={createHouseholdInvite} onCopyInvite={()=>{void copyInvite();}} onRetrySync={retrySync} onReloadShared={reloadShared} onMergeLocalChanges={mergeLocalChanges} onSignOut={auth.logout} celebrationsOn={celebrationsOn} onToggleCelebrations={toggleCelebrations}><Switch>
    <Route path="/"><SavingsHomePage data={data} setData={updateAppData} levelProgress={householdLevel} levelCelebrating={pendingLevelCelebration} onLevelCelebrationEnd={onLevelCelebrationEnd} onRemoveDemo={removeDemo}/></Route>
    <Route path="/pantry"><PantryPage data={data} setData={updateAppData} onTryDemo={tryDemo} onScanReceipt={openReceiptScan}/></Route>
    <Route path="/meals"><MealsPage data={data} setData={updateAppData}/></Route>
    <Route path="/shop"><ShopPage data={data} setData={updateAppData} onScanReceipt={openReceiptScan}/></Route>
    <Route path="/spending"><SpendingPage purchases={data.purchases} currentBudget={data.prefs.weeklyBudget} usualStore={data.prefs.store} onSavePurchase={savePurchase} onScanReceipt={openReceiptScan} pantryAddedBy={id=>data.pantry.filter(item=>item.fromPurchaseId===id).length} onRemovePurchase={removePurchase}/></Route>
    <Route path="/together"><WeeklyMatchPage weekStart={mondayOf(localDateKey())} meals={visibleMeals(data)} groceries={data.groceries} pantryNames={data.pantry.map(item=>item.name)} pantry={data.pantry} usualStore={data.prefs.store} onMatch={handleMatch} groceryDeck={<SwipeGroceryDeck data={data} setData={updateAppData}/>}/></Route>
    <Route path="/friends"><FriendsPage currentUserId={auth.user!.id} meals={data.meals} inviteCode={new URLSearchParams(window.location.search).get('inviteCode')} onSaveRecipe={recipe=>{const copy:Meal={...recipe,id:crypto.randomUUID(),category:recipe.category as MealCategory};updateAppData({...data,meals:[...data.meals,copy]});}}/></Route>
    <Route path="/share"><ShareTargetPage/></Route>
    <Route path="/recap"><RecapPage summary={recap}/></Route>
    <Route path="/account"><AccountPage user={auth.user!} household={household} onSignOut={auth.logout}/></Route>
    <Route component={NotFound}/>
  </Switch>
  {inviteCode&&<Modal title="Join another household?" onClose={dismissInvite}><div className="space-y-4" data-testid="sheet-switch-household">
    <p className="text-sm leading-relaxed text-muted-foreground">You opened an invite to another household. Each account belongs to one household, so joining means leaving {household.name}.</p>
    <LeaveHousehold household={household} userId={auth.user!.id} inviteCode={inviteCode} onCancel={dismissInvite}/>
  </div></Modal>}
  {showSetup&&<HouseholdSetupSteps householdName={household.name} memberCount={household.memberCount} inviteUrl={inviteUrl} invitePending={createInviteMutation.isPending} inviteError={inviteError} inviteNotice={inviteNotice} onCreateInvite={createHouseholdInvite} stores={householdStores(data.prefs)} weeklyBudget={data.prefs.weeklyBudget} onSavePrefs={prefs=>updateAppData({...dataRef.current,prefs:prefsForStores({...dataRef.current.prefs,weeklyBudget:prefs.weeklyBudget},prefs.stores)})} onSaveGoal={goal=>{const current=dataRef.current;if(current.savingsGoals.length>=3)return;updateAppData({...current,savingsGoals:[...current.savingsGoals,{id:crypto.randomUUID(),name:goal.name,emoji:goal.emoji,targetAmount:goal.targetAmount,createdAt:new Date().toISOString(),isActive:!current.savingsGoals.some(item=>item.isActive),includeTargetOnRecap:false}]});}} onFinish={finishSetup}/>}
  <ReceiptScanFlow ref={receiptFlowRef} pantry={data.pantry} purchases={data.purchases} weeklyBudget={data.prefs.weeklyBudget} receiptNames={data.receiptNames??[]} isFood={name=>categoryGuess(name)!=='Household'} onSave={saveReceipt}/>
  {celebrationsOn&&!showSetup&&activeCelebration&&<BodyPortal><CelebrationOverlay key={activeCelebration.key} celebration={activeCelebration} onDismiss={()=>markCelebrationsSeen([activeCelebration.key])}/></BodyPortal>}
  </AppShell></RoutedErrorBoundary>
}
