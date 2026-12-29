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

/** Celebrations dedupe by key; "seen" marks from every phone are kept so nobody sees one twice. */
function mergeCelebrations(localValue: unknown, sharedValue: unknown, preferLocal: boolean): JsonRecord[] {
  const keyOf = (item: JsonRecord) => normalized(item.key) || byIdOrName(item);
  const seenByKey = new Map<string, Set<string>>();
  for (const item of [...asList(localValue), ...asList(sharedValue)]) {
    const key = keyOf(item);
    if (!key) continue;
    const seen = seenByKey.get(key) ?? new Set<string>();
    if (Array.isArray(item.seenBy)) for (const id of item.seenBy) if (typeof id === "string") seen.add(id);
    seenByKey.set(key, seen);
  }
  const merged = preferLocal
    ? mergeListPreferLocal(localValue, sharedValue, keyOf)
    : mergeList(localValue, sharedValue, keyOf);
  return merged
    .map((item): JsonRecord => ({ ...item, seenBy: [...(seenByKey.get(keyOf(item)) ?? [])] }))
    .sort((a, b) => String(a.occurredAt ?? "").localeCompare(String(b.occurredAt ?? "")))
    .slice(-60);
}

/** One entry per item: keep whichever phone saw the newer receipt, and keep both phones' price points. */
function mergePriceHistory(localValue: unknown, sharedValue: unknown): JsonRecord[] {
  const byKey = new Map<string, JsonRecord>();
  for (const item of [...asList(sharedValue), ...asList(localValue)]) {
    const key = normalized(item.key);
    if (!key) continue;
    const existing = byKey.get(key);
    if (!existing) { byKey.set(key, item); continue; }
    const newer = String(item.lastPaidAt ?? "") > String(existing.lastPaidAt ?? "") ? item : existing;
    const points = new Map<string, JsonRecord>();
    for (const point of [...asList(existing.prices), ...asList(item.prices)]) {
      points.set(`${String(point.paidAt ?? "")}|${String(point.price ?? "")}`, point);
    }
    byKey.set(key, {
      ...newer,
      prices: [...points.values()].sort((a, b) => String(b.paidAt ?? "").localeCompare(String(a.paidAt ?? ""))).slice(0, 6),
    });
  }
  return [...byKey.values()];
}

/** Remembered receipt names: one per key, the most recently taught wins. */
function mergeReceiptNames(localValue: unknown, sharedValue: unknown): JsonRecord[] {
  const byKey = new Map<string, JsonRecord>();
  for (const item of [...asList(sharedValue), ...asList(localValue)]) {
    const key = typeof item.key === "string" ? item.key : "";
    if (!key || typeof item.name !== "string") continue;
    const existing = byKey.get(key);
    if (!existing || String(item.learnedAt ?? "") > String(existing.learnedAt ?? "")) byKey.set(key, item);
  }
  return [...byKey.values()].slice(-500);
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
    cheaperSwaps: mergeList(local.cheaperSwaps, shared.cheaperSwaps, byIdOrName),
    savingsGoals: mergeList(local.savingsGoals, shared.savingsGoals, byIdOrName),
    celebrations: mergeCelebrations(local.celebrations, shared.celebrations, false),
    priceHistory: mergePriceHistory(local.priceHistory, shared.priceHistory),
    receiptNames: mergeReceiptNames(local.receiptNames, shared.receiptNames),
    hiddenStarterMealIds: [...new Set([
      ...(Array.isArray(local.hiddenStarterMealIds) ? local.hiddenStarterMealIds.filter((id): id is string => typeof id === "string") : []),
      ...(Array.isArray(shared.hiddenStarterMealIds) ? shared.hiddenStarterMealIds.filter((id): id is string => typeof id === "string") : []),
    ])],
    bestNoWasteStreak: Math.max(
      typeof local.bestNoWasteStreak === "number" ? local.bestNoWasteStreak : 0,
      typeof shared.bestNoWasteStreak === "number" ? shared.bestNoWasteStreak : 0,
    ),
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
    cheaperSwaps: mergeListPreferLocal(local.cheaperSwaps, shared.cheaperSwaps, byIdOrName),
    savingsGoals: mergeListPreferLocal(local.savingsGoals, shared.savingsGoals, byIdOrName),
    celebrations: mergeCelebrations(local.celebrations, shared.celebrations, true),
    priceHistory: mergePriceHistory(local.priceHistory, shared.priceHistory),
    receiptNames: mergeReceiptNames(local.receiptNames, shared.receiptNames),
    hiddenStarterMealIds: [...new Set([
      ...(Array.isArray(local.hiddenStarterMealIds) ? local.hiddenStarterMealIds.filter((id): id is string => typeof id === "string") : []),
      ...(Array.isArray(shared.hiddenStarterMealIds) ? shared.hiddenStarterMealIds.filter((id): id is string => typeof id === "string") : []),
    ])],
    bestNoWasteStreak: Math.max(
      typeof local.bestNoWasteStreak === "number" ? local.bestNoWasteStreak : 0,
      typeof shared.bestNoWasteStreak === "number" ? shared.bestNoWasteStreak : 0,
    ),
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

/**
 * Backfills every collection the app reads, so households saved before a feature
 * existed (no savings goals, celebrations, etc.) load with safe empty defaults.
 * Returns null when the core kitchen lists are missing.
 */
export function normalizeHouseholdData(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const parsed = value as Record<string, unknown>;
  if (!Array.isArray(parsed.pantry) || !Array.isArray(parsed.meals) || !Array.isArray(parsed.groceries)) return null;
  const prefs = asRecord(parsed.prefs);
  const list = (key: string) => (Array.isArray(parsed[key]) ? parsed[key] : []);
  const budget = prefs.weeklyBudget;
  return {
    pantry: parsed.pantry,
    meals: parsed.meals,
    groceries: parsed.groceries,
    prefs: {
      store: typeof prefs.store === "string" ? prefs.store : "Trader Joe’s",
      weeklyBudget: typeof budget === "number" && Number.isFinite(budget) && budget >= 0 ? budget : 85,
      // Every store the household shops at (the usual store first); older data has only `store`.
      ...(Array.isArray(prefs.stores)
        ? { stores: prefs.stores.filter((name): name is string => typeof name === "string" && name.trim() !== "").slice(0, 12) }
        : {}),
      // What each store is for (bulk, household, backup…), keyed by lower-case store name.
      ...(prefs.storeRoles && typeof prefs.storeRoles === "object" && !Array.isArray(prefs.storeRoles)
        ? { storeRoles: Object.fromEntries(Object.entries(prefs.storeRoles as Record<string, unknown>).filter(([key, role]) => key.length <= 40 && typeof role === "string" && ["bulk", "household", "backup", "other"].includes(role)).slice(0, 12)) }
        : {}),
    },
    mealPlan: parsed.mealPlan && typeof parsed.mealPlan === "object" && !Array.isArray(parsed.mealPlan) ? parsed.mealPlan : {},
    purchases: list("purchases"),
    foodUses: list("foodUses"),
    mealsMade: list("mealsMade"),
    overbuyAvoided: list("overbuyAvoided"),
    cheaperSwaps: list("cheaperSwaps"),
    savingsGoals: list("savingsGoals"),
    hiddenStarterMealIds: (list("hiddenStarterMealIds") as unknown[]).filter((id): id is string => typeof id === "string"),
    demoSession: parsed.demoSession && typeof parsed.demoSession === "object" ? parsed.demoSession : null,
    celebrations: list("celebrations"),
    priceHistory: list("priceHistory"),
    receiptNames: list("receiptNames"),
    bestNoWasteStreak: typeof parsed.bestNoWasteStreak === "number" && parsed.bestNoWasteStreak >= 0 ? parsed.bestNoWasteStreak : 0,
  };
}
