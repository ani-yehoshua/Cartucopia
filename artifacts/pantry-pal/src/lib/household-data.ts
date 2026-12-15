type JsonRecord = Record<string, unknown>;

function asRecord(value: unknown): JsonRecord {
  return value && typeof value === "object" && !Array.isArray(value)
    ? value as JsonRecord
    : {};
}

function asList(value: unknown): JsonRecord[] {
  return Array.isArray(value)
    ? value.filter((item): item is JsonRecord => !!item && typeof item === "object" && !Array.isArray(item))
    : [];
}

function normalized(value: unknown): string {
  return typeof value === "string" ? value.trim().toLocaleLowerCase().replace(/\s+/g, " ") : "";
}

function byIdOrName(item: JsonRecord): string {
  return normalized(item.id) || normalized(item.name);
}

function byNameCategory(item: JsonRecord): string {
  return `${normalized(item.name)}|${normalized(item.category)}`;
}

function byGrocery(item: JsonRecord): string {
  return `${normalized(item.name)}|${normalized(item.category)}|${normalized(item.store)}`;
}

function mergeList(
  localValue: unknown,
  sharedValue: unknown,
  keyOf: (item: JsonRecord) => string,
): JsonRecord[] {
  const shared = asList(sharedValue);
  const merged = [...shared];
  const seen = new Set(shared.map(keyOf).filter(Boolean));
  for (const item of asList(localValue)) {
    const key = keyOf(item);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    merged.push(item);
  }
  return merged;
}

function mergeListPreferLocal(
  localValue: unknown,
  sharedValue: unknown,
  keyOf: (item: JsonRecord) => string,
): JsonRecord[] {
  const merged = asList(localValue);
  const indexByKey = new Map<string, number>();
  merged.forEach((item, index) => {
    const key = keyOf(item);
    if (key) indexByKey.set(key, index);
  });
  for (const item of asList(sharedValue)) {
    const key = keyOf(item);
    if (!key) continue;
    const existingIndex = indexByKey.get(key);
    if (existingIndex === undefined) {
      indexByKey.set(key, merged.length);
      merged.push(item);
    }
  }
  return merged;
}

export function mergeHouseholdState(
  localValue: Record<string, unknown>,
  sharedValue: Record<string, unknown>,
): Record<string, unknown> {
  const local = asRecord(localValue);
  const shared = asRecord(sharedValue);
  const localPrefs = asRecord(local.prefs);
  const sharedPrefs = asRecord(shared.prefs);
  const localMealPlan = asRecord(local.mealPlan);
  const sharedMealPlan = asRecord(shared.mealPlan);

  return {
    ...local,
    ...shared,
    pantry: mergeList(local.pantry, shared.pantry, byNameCategory),
    meals: mergeList(local.meals, shared.meals, byNameCategory),
    groceries: mergeList(local.groceries, shared.groceries, byGrocery),
    mealPlan: { ...localMealPlan, ...sharedMealPlan },
    purchases: mergeList(local.purchases, shared.purchases, byIdOrName),
    foodUses: mergeList(local.foodUses, shared.foodUses, byIdOrName),
    mealsMade: mergeList(local.mealsMade, shared.mealsMade, byIdOrName),
    overbuyAvoided: mergeList(local.overbuyAvoided, shared.overbuyAvoided, byIdOrName),
    prefs: { ...localPrefs, ...sharedPrefs },
  };
}

export function mergeHouseholdStatePreferLocal(
  localValue: Record<string, unknown>,
  sharedValue: Record<string, unknown>,
): Record<string, unknown> {
  const local = asRecord(localValue);
  const shared = asRecord(sharedValue);
  const localPrefs = asRecord(local.prefs);
  const sharedPrefs = asRecord(shared.prefs);
  const localMealPlan = asRecord(local.mealPlan);
  const sharedMealPlan = asRecord(shared.mealPlan);

  return {
    ...shared,
    ...local,
    pantry: mergeListPreferLocal(local.pantry, shared.pantry, byNameCategory),
    meals: mergeListPreferLocal(local.meals, shared.meals, byNameCategory),
    groceries: mergeListPreferLocal(local.groceries, shared.groceries, byGrocery),
    mealPlan: { ...sharedMealPlan, ...localMealPlan },
    purchases: mergeListPreferLocal(local.purchases, shared.purchases, byIdOrName),
    foodUses: mergeListPreferLocal(local.foodUses, shared.foodUses, byIdOrName),
    mealsMade: mergeListPreferLocal(local.mealsMade, shared.mealsMade, byIdOrName),
    overbuyAvoided: mergeListPreferLocal(local.overbuyAvoided, shared.overbuyAvoided, byIdOrName),
    prefs: { ...sharedPrefs, ...localPrefs },
  };
}

export function hasHouseholdStateShape(value: unknown): value is Record<string, unknown> {
  const state = asRecord(value);
  const prefs = asRecord(state.prefs);
  return Array.isArray(state.pantry) &&
    Array.isArray(state.meals) &&
    Array.isArray(state.groceries) &&
    typeof prefs.store === "string" &&
    typeof prefs.weeklyBudget === "number" &&
    Number.isFinite(prefs.weeklyBudget) &&
    prefs.weeklyBudget >= 0;
}
