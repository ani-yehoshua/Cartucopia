import { freshnessFor } from './food-history.ts';
import type { FreshnessItem } from './food-history';
import { ingredientsMatch } from './grocery-planning.ts';

export interface FridgeFirstMeal {
  id: string;
  name: string;
  ingredients: string[];
}

export interface FridgeFirstPantryItem extends Pick<FreshnessItem, 'name' | 'category' | 'addedAt' | 'freshUntil' | 'estimatedCost' | 'remainingFraction' | 'isHalfUsed' | 'isLeftover'> {}

export interface FridgeFirstFit {
  usedPantryNames: string[];
  missingIngredients: string[];
  savesAbout: number;
  urgency: number;
}

/** Ingredients nearly every kitchen has; they never count as "using" or "missing" food. */
const STAPLES = /^(salt|pepper|black pepper|salt and pepper|water|olive oil|oil|vegetable oil|cooking spray|ice)$/i;
const FOOD_CATEGORIES = new Set(['Produce', 'Dairy', 'Pantry', 'Protein', 'Bakery']);

/** Turns "2 cups baby spinach, washed" into "baby spinach" for display and the grocery list. */
export function ingredientDisplayName(ingredient: string): string {
  const withoutNotes = ingredient.replace(/\([^)]*\)/g, ' ').split(',')[0];
  const words = withoutNotes
    .replace(/^\s*(about\s+)?(\d+\s+\d+\/\d+|\d+\/\d+|½|¼|¾|\d+(?:\.\d+)?|one|two|three|four|five|a|an|half)\s*/i, '')
    .trim()
    .split(/\s+/);
  const units = /^(cups?|tbsp|tablespoons?|tsp|teaspoons?|oz|ounces?|lbs?|pounds?|g|grams?|kg|ml|l|cloves?|cans?|packages?|bags?|bunch(es)?|slices?|pieces?|handfuls?|pinch|dash|heads?|stalks?|sprigs?|jars?|pints?)$/i;
  while (words.length > 1 && (units.test(words[0]) || /^(of|small|medium|large)$/i.test(words[0]))) words.shift();
  const name = words.join(' ').trim();
  return name ? name.charAt(0).toLocaleUpperCase() + name.slice(1) : ingredient.trim();
}

export function isStapleIngredient(ingredient: string): boolean {
  return STAPLES.test(ingredientDisplayName(ingredient).toLocaleLowerCase());
}

function pantryUrgency(item: FridgeFirstPantryItem, today?: string): number {
  const freshness = freshnessFor(item, today);
  let score = 1;
  if (freshness.status === 'past') score += 4;
  else if (freshness.status === 'soon') score += 4 - Math.min(3, freshness.daysRemaining ?? 3);
  if (item.isLeftover) score += 2;
  if (item.isHalfUsed) score += 1;
  return score;
}

export function fridgeFirstFit(
  meal: Pick<FridgeFirstMeal, 'ingredients'>,
  pantry: FridgeFirstPantryItem[],
  today?: string,
): FridgeFirstFit {
  const food = pantry.filter((item) => FOOD_CATEGORIES.has(item.category) || item.isLeftover);
  const used = new Map<string, FridgeFirstPantryItem>();
  const missing: string[] = [];
  for (const ingredient of meal.ingredients) {
    if (isStapleIngredient(ingredient)) continue;
    const name = ingredientDisplayName(ingredient);
    const match = food.find((item) => ingredientsMatch(name, item.name) || ingredientsMatch(ingredient, item.name));
    if (match) used.set(match.name.toLocaleLowerCase(), match);
    else missing.push(ingredientDisplayName(ingredient));
  }
  const usedItems = [...used.values()];
  return {
    usedPantryNames: usedItems.map((item) => item.name),
    missingIngredients: [...new Set(missing)],
    savesAbout: usedItems.reduce((sum, item) =>
      sum + (item.estimatedCost ?? 0) * Math.max(0, Math.min(1, item.remainingFraction ?? 1)), 0),
    urgency: usedItems.reduce((sum, item) => sum + pantryUrgency(item, today), 0),
  };
}

/**
 * Builds the dinner deck: meals that use pantry food come first (the ones
 * rescuing food closest to its freshness date lead), with a few "something
 * new" cards woven in so the deck never feels like leftovers only.
 */
export function orderFridgeFirst<T extends FridgeFirstMeal>(
  meals: T[],
  pantry: FridgeFirstPantryItem[],
  options: { newCardEvery?: number; maxNewCards?: number; today?: string } = {},
): Array<T & { fit: FridgeFirstFit; isSomethingNew: boolean }> {
  const every = options.newCardEvery ?? 3;
  const maxNew = options.maxNewCards ?? 3;
  const scored = meals.map((meal) => ({ ...meal, fit: fridgeFirstFit(meal, pantry, options.today) }));
  const fridge = scored
    .filter((meal) => meal.fit.usedPantryNames.length > 0)
    .sort((a, b) =>
      b.fit.urgency - a.fit.urgency ||
      b.fit.usedPantryNames.length - a.fit.usedPantryNames.length ||
      a.fit.missingIngredients.length - b.fit.missingIngredients.length ||
      a.name.localeCompare(b.name),
    );
  const fresh = scored.filter((meal) => meal.fit.usedPantryNames.length === 0).slice(0, fridge.length ? maxNew : scored.length);
  const deck: Array<T & { fit: FridgeFirstFit; isSomethingNew: boolean }> = [];
  let newIndex = 0;
  fridge.forEach((meal, index) => {
    deck.push({ ...meal, isSomethingNew: false });
    if ((index + 1) % every === 0 && newIndex < fresh.length) deck.push({ ...fresh[newIndex++], isSomethingNew: true });
  });
  while (newIndex < fresh.length) deck.push({ ...fresh[newIndex++], isSomethingNew: true });
  return deck;
}

/** Grocery-list names for a matched dinner: only what the pantry and current list don't already cover. */
export function missingGroceriesForMeal(
  ingredients: string[],
  pantryNames: string[],
  groceryNames: string[],
): string[] {
  const result: string[] = [];
  for (const ingredient of ingredients) {
    if (isStapleIngredient(ingredient)) continue;
    const display = ingredientDisplayName(ingredient);
    const covers = (name: string) => ingredientsMatch(display, name) || ingredientsMatch(ingredient, name);
    if (pantryNames.some(covers)) continue;
    if (groceryNames.some(covers)) continue;
    if (result.some((name) => ingredientsMatch(name, display))) continue;
    result.push(display);
  }
  return result;
}
