export interface PlanningMeal {
  dayKey: string;
  dayLabel: string;
  name: string;
  ingredients: string[];
}

export interface PlanningPantryItem {
  name: string;
  quantity: string;
  isHalfUsed?: boolean;
  remainingFraction?: number;
  isLeftover?: boolean;
}

export interface GroceryNeed {
  noMealUses: boolean;
  mealNames: string[];
  usageLabel: string;
  plannedQuantity: number;
  pantryQuantity: number | null;
  buyQuantity: number | null;
  buyQuantityLabel: string;
  unit: string;
  quantityLabel: string;
  alreadyInPantry: boolean;
  fullyCovered: boolean;
  pantryMatches: string[];
}

interface ParsedAmount {
  amount: number;
  unit: string;
  name: string;
  explicit: boolean;
}

const FRACTIONS: Record<string, number> = {
  '1/2': 0.5,
  '½': 0.5,
  '1/4': 0.25,
  '¼': 0.25,
  '3/4': 0.75,
  '¾': 0.75,
};

const UNITS = new Set([
  'cup', 'cups', 'tbsp', 'tablespoon', 'tablespoons', 'tsp', 'teaspoon', 'teaspoons',
  'oz', 'ounce', 'ounces', 'lb', 'lbs', 'pound', 'pounds', 'g', 'gram', 'grams',
  'kg', 'ml', 'l', 'clove', 'cloves', 'can', 'cans', 'package', 'packages',
  'bag', 'bags', 'bunch', 'bunches', 'slice', 'slices', 'piece', 'pieces',
]);

const PREP_WORDS = new Set([
  'fresh', 'frozen', 'chopped', 'diced', 'minced', 'sliced', 'shredded',
  'grated', 'cooked', 'uncooked', 'large', 'small', 'medium', 'ripe',
  'drained', 'rinsed', 'boneless', 'skinless', 'optional', 'to', 'taste',
]);

function parseAmount(value: string, defaultName = ''): ParsedAmount {
  const trimmed = value.trim();
  const match = trimmed.match(/^(one|two|three|four|five|half|a half|\d+\s+\d+\/\d+|\d+\/\d+|½|¼|¾|\d+(?:\.\d+)?)\s*(.*)$/i);
  if (!match) return { amount: 1, unit: 'item', name: defaultName || trimmed, explicit: false };
  const token = match[1].toLocaleLowerCase();
  let amount = FRACTIONS[token] ?? ({
    one: 1, two: 2, three: 3, four: 4, five: 5, half: 0.5, 'a half': 0.5,
  } as Record<string, number>)[token] ?? Number(token);
  if (token.includes(' ')) {
    const [whole, fraction] = token.split(' ');
    amount = Number(whole) + (FRACTIONS[fraction] ?? 0);
  }
  const words = match[2].trim().split(/\s+/).filter(Boolean);
  const firstWord = words[0]?.toLocaleLowerCase().replace(/[.,]/g, '');
  const unit = firstWord && UNITS.has(firstWord) ? normalizeUnit(firstWord) : 'item';
  const nameWords = firstWord && UNITS.has(firstWord) ? words.slice(1) : words;
  return {
    amount: Number.isFinite(amount) && amount > 0 ? amount : 1,
    unit,
    name: nameWords.join(' ') || defaultName || trimmed,
    explicit: true,
  };
}

function normalizeUnit(unit: string): string {
  const singular: Record<string, string> = {
    cups: 'cup', tablespoons: 'tbsp', tablespoon: 'tbsp', teaspoons: 'tsp',
    teaspoon: 'tsp', ounces: 'oz', ounce: 'oz', lbs: 'lb', pound: 'lb',
    pounds: 'lb', grams: 'g', gram: 'g', kilograms: 'kg', cloves: 'clove',
    cans: 'can', packages: 'package', bags: 'bag', bunches: 'bunch',
    slices: 'slice', pieces: 'piece',
  };
  return singular[unit] ?? unit;
}

function normalizeName(value: string): string[] {
  return value
    .toLocaleLowerCase()
    .replace(/^\s*(one|two|three|four|five|half|a half|\d+\s+\d+\/\d+|\d+\/\d+|½|¼|¾|\d+(?:\.\d+)?)\s*/, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter((word) => word && !PREP_WORDS.has(word))
    .map((word) => word.endsWith('ies') ? `${word.slice(0, -3)}y` : word.endsWith('s') && !word.endsWith('ss') ? word.slice(0, -1) : word);
}

export function ingredientsMatch(left: string, right: string): boolean {
  const a = normalizeName(left);
  const b = normalizeName(right);
  if (!a.length || !b.length) return false;
  const smaller = a.length <= b.length ? a : b;
  const larger = new Set(a.length <= b.length ? b : a);
  return smaller.every((token) => larger.has(token));
}

function pantryAmount(item: PlanningPantryItem): ParsedAmount | null {
  const match = item.quantity.trim().match(/^(one|two|three|four|five|half|a half|\d+\s+\d+\/\d+|\d+\/\d+|½|¼|¾|\d+(?:\.\d+)?)/i);
  if (!match) return null;
  const parsed = parseAmount(item.quantity);
  const factor = item.isHalfUsed ? (item.remainingFraction ?? 0.5) : (item.remainingFraction ?? 1);
  return { ...parsed, amount: parsed.amount * Math.max(0, factor), name: item.name };
}

function formatQuantity(amount: number, unit: string, itemName: string): string {
  const quantity = Number.isInteger(amount) ? String(amount) : amount.toFixed(1).replace(/\.0$/, '');
  if (unit !== 'item') {
    const plural = ['oz', 'lb', 'g', 'kg', 'ml', 'l', 'tbsp', 'tsp'].includes(unit) || unit.endsWith('s') ? unit : `${unit}s`;
    return `${quantity} ${amount === 1 ? unit : plural} ${itemName}`;
  }
  const name = itemName.trim();
  const singular = name.endsWith('ies')
    ? `${name.slice(0, -3)}y`
    : name.endsWith('s') && !name.endsWith('ss')
      ? name.slice(0, -1)
      : name;
  const plural = singular.endsWith('y') ? `${singular.slice(0, -1)}ies` : `${singular}s`;
  return `${quantity} ${amount === 1 ? singular : plural}`;
}

export function calculateGroceryNeed(
  groceryName: string,
  meals: PlanningMeal[],
  pantry: PlanningPantryItem[],
): GroceryNeed {
  const uses: Array<{ dayKey: string; dayLabel: string; mealName: string; amount: number; unit: string }> = [];
  for (const meal of meals) {
    const matchingIngredients = meal.ingredients.filter((ingredient) => ingredientsMatch(groceryName, ingredient));
    if (matchingIngredients.length === 0) continue;
    const unique = new Set<string>();
    for (const ingredient of matchingIngredients) {
      const parsed = parseAmount(ingredient);
      const ingredientName = normalizeName(parsed.name).join(' ');
      if (unique.has(ingredientName)) continue;
      unique.add(ingredientName);
      uses.push({
        dayKey: meal.dayKey,
        dayLabel: meal.dayLabel,
        mealName: meal.name,
        amount: parsed.amount,
        unit: parsed.unit,
      });
    }
  }

  const pantryMatches = pantry.filter((item) => ingredientsMatch(groceryName, item.name));
  if (uses.length === 0) {
    return {
      noMealUses: true,
      mealNames: [],
      usageLabel: 'No planned meal uses this yet.',
      plannedQuantity: 0,
      pantryQuantity: null,
      buyQuantity: null,
      buyQuantityLabel: '',
      unit: 'item',
      quantityLabel: 'No meal planned',
      alreadyInPantry: pantryMatches.length > 0,
      fullyCovered: false,
      pantryMatches: pantryMatches.map((item) => item.name),
    };
  }

  const units = new Set(uses.map((use) => use.unit));
  const unit = units.size === 1 ? uses[0].unit : 'item';
  const plannedQuantity = unit === 'item'
    ? uses.reduce((sum, use) => sum + (use.unit === 'item' ? use.amount : 1), 0)
    : uses.reduce((sum, use) => sum + (use.unit === unit ? use.amount : 0), 0);
  const compatiblePantry = pantryMatches
    .map((item) => pantryAmount(item))
    .filter((amount): amount is ParsedAmount => amount !== null && (amount.unit === unit || unit === 'item'));
  const pantryQuantity = compatiblePantry.length > 0
    ? compatiblePantry.reduce((sum, amount) => sum + amount.amount, 0)
    : null;
  const buyQuantity = pantryQuantity === null ? plannedQuantity : Math.max(0, plannedQuantity - pantryQuantity);
  const fullyCovered = pantryQuantity !== null && pantryQuantity >= plannedQuantity;
  const mealNames = [...new Set(uses.map((use) => `${use.dayLabel}’s ${use.mealName}`))];
  const usageLabel = mealNames.length === 1
    ? `For ${mealNames[0]}.`
    : `For ${mealNames.slice(0, -1).join(', ')} and ${mealNames.at(-1)}.`;
  const buyLabel = formatQuantity(buyQuantity, unit, groceryName);
  const plannedLabel = formatQuantity(plannedQuantity, unit, groceryName);
  const pantryLabel = pantryQuantity === null ? '' : formatQuantity(pantryQuantity, unit, groceryName);
  const quantityLabel = fullyCovered
    ? `Already have enough (${pantryLabel})`
    : pantryQuantity !== null
      ? `Buy ${buyLabel} (you have ${pantryLabel}; plan needs ${plannedLabel})`
      : pantryMatches.length > 0
        ? `Buy ${buyLabel} (pantry amount is unclear; check before buying)`
        : `Buy ${buyLabel}`;

  return {
    noMealUses: false,
    mealNames,
    usageLabel,
    plannedQuantity,
    pantryQuantity,
    buyQuantity,
    buyQuantityLabel: buyLabel,
    unit,
    quantityLabel,
    alreadyInPantry: pantryMatches.length > 0,
    fullyCovered,
    pantryMatches: pantryMatches.map((item) => item.name),
  };
}
