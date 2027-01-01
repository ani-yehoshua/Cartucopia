import type { PantryCategory } from './food-history.ts';

/**
 * Turns a pasted list (Notes app, a text from a partner, a recipe's ingredient
 * block) into clean grocery or pantry rows: one item per line or comma-separated,
 * with bullets and checkboxes stripped, quantities parsed, and duplicates merged.
 */

export interface ParsedListItem {
  /** Lower-case, singular form used to spot duplicates. */
  key: string;
  name: string;
  amount: number | null;
  unit: string;
  category: PantryCategory;
  /** How many raw lines were folded into this row. */
  mergedLines: number;
}

export interface ExistingItem {
  id: string;
  name: string;
}

export interface ListImportRow extends ParsedListItem {
  /** Set when this row adds to something already on the list or shelf. */
  mergeWith?: ExistingItem;
}

const UNIT_ALIASES: Record<string, string> = {
  lb: 'lb', lbs: 'lb', pound: 'lb', pounds: 'lb',
  oz: 'oz', ounce: 'oz', ounces: 'oz',
  kg: 'kg', kilo: 'kg', kilos: 'kg', g: 'g', gram: 'g', grams: 'g',
  l: 'l', liter: 'l', liters: 'l', litre: 'l', litres: 'l', ml: 'ml',
  gal: 'gallon', gallon: 'gallon', gallons: 'gallon',
  qt: 'quart', quart: 'quart', quarts: 'quart', pint: 'pint', pints: 'pint',
  cup: 'cup', cups: 'cup', tbsp: 'tbsp', tsp: 'tsp',
  can: 'can', cans: 'can', jar: 'jar', jars: 'jar', bottle: 'bottle', bottles: 'bottle',
  bag: 'bag', bags: 'bag', box: 'box', boxes: 'box', pack: 'pack', packs: 'pack',
  package: 'pack', packages: 'pack', pkg: 'pack', carton: 'carton', cartons: 'carton',
  bunch: 'bunch', bunches: 'bunch', head: 'head', heads: 'head', loaf: 'loaf', loaves: 'loaf',
  dozen: 'dozen', doz: 'dozen', clove: 'clove', cloves: 'clove', tub: 'tub', tubs: 'tub',
};

const WORD_NUMBERS: Record<string, number> = {
  a: 1, an: 1, one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10,
  twelve: 12, half: 0.5, couple: 2, few: 3,
};

const FRACTIONS: Record<string, number> = { '½': 0.5, '¼': 0.25, '¾': 0.75, '⅓': 1 / 3, '⅔': 2 / 3 };

/** Words that continue the item before a comma ("chicken thighs, boneless") rather than start a new one. */
const CONTINUATION = /^(boneless|skinless|diced|chopped|sliced|minced|shredded|grated|peeled|drained|rinsed|optional|unsalted|salted|low[- ]sodium|organic|large|small|medium|ripe|fresh|frozen|softened|melted|to taste|divided|plus more)\b/i;

const BULLET = /^\s*(?:[-*•·◦▪▫●○■□▢►▶➤→✓✔✅☐☑☒🔲🔳⬜️\uFFFC]+|\[\s*[xX✓✔ ]?\s*\]|\(\s*[xX ]?\s*\)|\d{1,3}[.)]\s+|[a-z][.)]\s+)\s*/u;

const CATEGORY_RULES: Array<[PantryCategory, RegExp]> = [
  ['Household', /\b(soap|detergent|cleaner|bleach|paper towels?|toilet paper|tissues?|sponges?|trash bags?|bin bags?|foil|plastic wrap|cling film|dishwasher|laundry|shampoo|conditioner|toothpaste|toothbrush|deodorant|razors?|batteries|light ?bulbs?|napkins?|diapers?|wipes)\b/i],
  ['Protein', /\b(chicken|beef|pork|turkey|lamb|steak|bacon|sausages?|ham|salmon|tuna|cod|shrimp|prawns?|fish|tofu|tempeh|mince|ground (?:beef|turkey|pork)|meatballs?|lentils?|chickpeas?|beans?)\b/i],
  ['Dairy', /\b(milk|cheese|cheddar|mozzarella|parmesan|feta|yogh?urt|butter|cream|sour cream|eggs?|half and half|creamer|kefir|cottage cheese|ricotta)\b/i],
  ['Bakery', /\b(bread|loaf|bagels?|tortillas?|buns?|rolls?|croissants?|pita|naan|baguette|muffins?|english muffins?|sourdough|wraps?)\b/i],
  ['Produce', /\b(apples?|bananas?|oranges?|lemons?|limes?|berries|strawberries|blueberries|raspberries|grapes?|melon|watermelon|peach(?:es)?|pears?|plums?|mangoe?s?|pineapple|avocados?|tomato(?:es)?|potato(?:es)?|onions?|garlic|ginger|carrots?|celery|broccoli|cauliflower|spinach|kale|lettuce|greens|arugula|cabbage|peppers?|cucumbers?|zucchini|squash|mushrooms?|corn|peas|green beans|herbs?|basil|cilantro|parsley|mint|scallions?|leeks?|sweet potato(?:es)?|asparagus|beets?|radish(?:es)?|fruit|veg(?:gie|etable)s?)\b/i],
  ['Pantry', /\b(rice|pasta|spaghetti|noodles|flour|sugar|salt|oil|olive oil|vinegar|sauce|soy sauce|ketchup|mustard|mayo|honey|syrup|jam|peanut butter|cereal|oats|granola|crackers|chips|nuts|almonds|coffee|tea|stock|broth|spices?|cumin|paprika|cinnamon|baking (?:soda|powder)|yeast|canned|tins?|quinoa|couscous|salsa|chocolate|cookies|snacks?)\b/i],
];

/** Guesses a pantry shelf for a grocery name. */
export function guessCategory(name: string): PantryCategory {
  for (const [category, pattern] of CATEGORY_RULES) if (pattern.test(name)) return category;
  return 'Other';
}

function singular(word: string): string {
  if (word.length <= 3 || word.endsWith('ss') || word.endsWith('us')) return word;
  if (word.endsWith('ies')) return `${word.slice(0, -3)}y`;
  if (/(?:ch|sh|x|o)es$/.test(word)) return word.slice(0, -2);
  if (word.endsWith('s')) return word.slice(0, -1);
  return word;
}

/** Normalised identity for an item name: "Bananas" and "banana" match; "Oat milk" and "milk" don't. */
export function itemKeyFor(name: string): string {
  return name
    .replace(/\s*\([^)]*\)\s*$/, '')
    .toLocaleLowerCase()
    .replace(/[’']/g, '')
    .replace(/[^\p{L}\p{N}\s]/gu, ' ')
    .split(/\s+/)
    .filter(Boolean)
    .map(singular)
    .join(' ');
}

function numberFrom(token: string): number | null {
  const lower = token.toLocaleLowerCase();
  if (FRACTIONS[lower] !== undefined) return FRACTIONS[lower];
  if (WORD_NUMBERS[lower] !== undefined) return WORD_NUMBERS[lower];
  const mixed = lower.match(/^(\d+)([½¼¾⅓⅔])$/);
  if (mixed) return Number(mixed[1]) + FRACTIONS[mixed[2]];
  const fraction = lower.match(/^(\d+)\/(\d+)$/);
  if (fraction && Number(fraction[2]) > 0) return Number(fraction[1]) / Number(fraction[2]);
  const value = Number(lower.replace(',', '.'));
  return Number.isFinite(value) && value > 0 ? value : null;
}

function tidyName(value: string): string {
  const cleaned = value
    .replace(/\s+/g, ' ')
    .replace(/^(?:of|x)\s+/i, '')
    .replace(/[\s.,;:!-]+$/, '')
    .trim();
  return cleaned ? cleaned.charAt(0).toLocaleUpperCase() + cleaned.slice(1) : '';
}

/** Parses one cleaned line like "2 lbs chicken", "milk x2", "½ gallon milk" or "eggs (dozen)". */
export function parseListLine(line: string): Omit<ParsedListItem, 'mergedLines'> | null {
  let text = line.replace(BULLET, '').replace(BULLET, '').trim();
  if (!text || /^[\p{P}\p{S}\s]+$/u.test(text)) return null;
  // Section headings like "Produce:" or "GROCERIES" carry no item.
  if (/:$/.test(text) || /^(grocer(?:y|ies)( list)?|shopping( list)?|to buy|list|pantry|todo|to do)$/i.test(text)) return null;

  let amount: number | null = null;
  let unit = '';

  // Trailing counts: "milk x2", "milk ×2", "milk - 2", "milk (2)", "milk (2 lbs)"
  const trailing = text.match(/^(.*?)(?:\s*[x×]\s*(\d+(?:[.,]\d+)?)|\s+-\s*(\d+(?:[.,]\d+)?)\s*([a-z]+)?|\s*\(\s*(\d+(?:[.,]\d+)?|[½¼¾])\s*([a-z]+)?\s*\))\s*$/i);
  if (trailing && trailing[1].trim()) {
    const value = trailing[2] ?? trailing[3] ?? trailing[5];
    const trailingUnit = (trailing[4] ?? trailing[6] ?? '').toLocaleLowerCase();
    amount = numberFrom(value);
    if (trailingUnit && UNIT_ALIASES[trailingUnit]) unit = UNIT_ALIASES[trailingUnit];
    text = trailing[1].trim();
  }

  // Leading counts: "2 lbs chicken", "2x milk", "1/2 cup oats", "a dozen eggs", "1.5kg rice"
  if (amount === null) {
    const leading = text.match(/^(\d+\s+\d+\/\d+|\d+[½¼¾⅓⅔]|\d+\/\d+|\d+(?:[.,]\d+)?|[½¼¾⅓⅔]|a|an|one|two|three|four|five|six|seven|eight|nine|ten|twelve|half|couple|few)(?:\s*[x×])?(?:\s+of)?(?:(?<=[\d½¼¾⅓⅔x×])(?=[a-z])|(?=\s))\s*(.*)$/i);
    if (leading && leading[2]) {
      const token = leading[1];
      const parts = token.split(/\s+/);
      amount = parts.length === 2 ? (numberFrom(parts[0]) ?? 0) + (numberFrom(parts[1]) ?? 0) : numberFrom(token);
      text = leading[2].trim();
      if (/^(couple|few)\s+of\b/i.test(text)) text = text.replace(/^(couple|few)\s+of\s+/i, '');
    }
  }

  const unitMatch = text.match(/^([a-z]+)\.?(?:\s+of)?\s+(.+)$/i);
  if (!unit && unitMatch && UNIT_ALIASES[unitMatch[1].toLocaleLowerCase()]) {
    unit = UNIT_ALIASES[unitMatch[1].toLocaleLowerCase()];
    text = unitMatch[2];
    if (amount === null) amount = 1;
  }
  if (unit === 'dozen' && amount !== null) {
    amount = amount * 12;
    unit = '';
  }
  if (amount === null && /\bdozen\b/i.test(text)) {
    amount = 12;
    text = text.replace(/\s*\(?\bdozen\b\)?\s*/i, ' ');
  }

  const name = tidyName(text);
  if (!name || name.length > 80) return null;
  return { key: itemKeyFor(name), name, amount, unit, category: guessCategory(name) };
}

function splitLine(line: string): string[] {
  const pieces = line.split(/\s*[,;]\s*/);
  const merged: string[] = [];
  for (const piece of pieces) {
    if (merged.length && (CONTINUATION.test(piece) || !piece.trim())) {
      if (piece.trim()) merged[merged.length - 1] += `, ${piece}`;
      continue;
    }
    merged.push(piece);
  }
  return merged;
}

function combine(target: ParsedListItem, next: Omit<ParsedListItem, 'mergedLines'>): void {
  target.mergedLines += 1;
  if (target.amount !== null && next.amount !== null && target.unit === next.unit) {
    target.amount = Math.round((target.amount + next.amount) * 100) / 100;
  } else if (target.amount === null && next.amount !== null) {
    target.amount = next.amount;
    target.unit = next.unit;
  }
}

/** Parses pasted text into clean rows, merging duplicates within the paste. */
export function parseListText(text: string): ParsedListItem[] {
  const rows: ParsedListItem[] = [];
  const byKey = new Map<string, ParsedListItem>();
  const lines = text.replace(/\r\n?|[\u2028\u2029]/g, '\n').replace(/\uFFFC/g, ' ').split(/\n|(?<=\S)\s+[•·]\s+/);
  for (const line of lines) {
    for (const piece of splitLine(line)) {
      // Drop trailing notes like "milk — the oat kind" only when separated by an em dash.
      const parsed = parseListLine(piece.replace(/\s+[—–]\s+.*$/, ''));
      if (!parsed) continue;
      const existing = byKey.get(parsed.key);
      if (existing) {
        combine(existing, parsed);
        continue;
      }
      const row = { ...parsed, mergedLines: 1 };
      byKey.set(parsed.key, row);
      rows.push(row);
    }
  }
  return rows.slice(0, 100);
}

/** Marks rows that match something already on the grocery list or pantry shelf. */
export function matchExisting(rows: ParsedListItem[], existing: ExistingItem[]): ListImportRow[] {
  const byKey = new Map<string, ExistingItem>();
  for (const item of existing) {
    const key = itemKeyFor(item.name);
    if (key && !byKey.has(key)) byKey.set(key, item);
  }
  return rows.map((row) => {
    const match = byKey.get(row.key);
    return match ? { ...row, mergeWith: match } : { ...row };
  });
}

const PLURAL_UNITS = new Set(['can', 'jar', 'bottle', 'bag', 'box', 'pack', 'carton', 'bunch', 'head', 'clove', 'tub', 'cup', 'gallon', 'quart', 'pint']);

function formatAmount(amount: number): string {
  const whole = Math.floor(amount);
  const rest = amount - whole;
  const fraction = Math.abs(rest - 0.5) < 0.01 ? '½' : Math.abs(rest - 0.25) < 0.01 ? '¼' : Math.abs(rest - 0.75) < 0.01 ? '¾' : '';
  if (fraction) return whole ? `${whole}${fraction}` : fraction;
  return Number.isInteger(amount) ? String(amount) : amount.toFixed(2).replace(/0+$/, '').replace(/\.$/, '');
}

/** A short quantity for display and pantry storage, e.g. "2 lb", "3", "2 cans". Empty when unknown. */
export function quantityLabel(row: Pick<ParsedListItem, 'amount' | 'unit'>): string {
  if (row.amount === null) return row.unit ? `1 ${row.unit}` : '';
  const amount = formatAmount(row.amount);
  if (!row.unit) return amount;
  if (row.unit === 'loaf') return `${amount} ${row.amount > 1 ? 'loaves' : 'loaf'}`;
  if (row.unit === 'box') return `${amount} ${row.amount > 1 ? 'boxes' : 'box'}`;
  if (row.unit === 'bunch') return `${amount} ${row.amount > 1 ? 'bunches' : 'bunch'}`;
  return `${amount} ${row.amount > 1 && PLURAL_UNITS.has(row.unit) ? `${row.unit}s` : row.unit}`;
}

/**
 * Adds a pasted quantity to an existing pantry quantity. Sums when both read as the
 * same unit ("2 cans" + "1 can" → "3 cans"); otherwise keeps both ("1 bag + 2 lb").
 */
export function combineQuantities(existing: string, added: Pick<ParsedListItem, 'amount' | 'unit'>): string {
  const addedLabel = quantityLabel(added);
  if (!addedLabel) return existing;
  const current = parseListLine(`${existing.trim()} item`);
  if (current && current.amount !== null && added.amount !== null && current.unit === added.unit && /^[\d½¼¾⅓⅔./\s]/.test(existing.trim())) {
    return quantityLabel({ amount: current.amount + added.amount, unit: added.unit });
  }
  return existing.trim() ? `${existing.trim()} + ${addedLabel}` : addedLabel;
}

/** True when shared text looks like a single web link rather than a list. */
export function sharedLinkFrom(text: string): string | null {
  const trimmed = text.trim();
  const match = trimmed.match(/https?:\/\/[^\s<>"']+/i);
  if (!match) return null;
  const rest = trimmed.replace(match[0], '').trim();
  // A link with a short caption ("Try this!") counts as a link share; a long list with a link in it doesn't.
  return rest.split('\n').filter((line) => line.trim()).length <= 2 && rest.length <= 200 ? match[0].replace(/[).,]+$/, '') : null;
}

/** A grocery name with its amount, as the list shows it: "Chicken (2 lb)". A bare count of one adds nothing. */
export function nameWithQuantity(name: string, quantity: string): string {
  const amount = quantity.trim();
  return amount && amount !== '1' ? `${name} (${amount})` : name;
}
