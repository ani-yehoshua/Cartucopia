import assert from "node:assert/strict";
import { test } from "node:test";
import { hasHouseholdStateShape, mergeHouseholdState, mergeHouseholdStatePreferLocal, normalizeHouseholdData } from "./household-data.ts";

test("merging keeps existing household records and adds unique device records", () => {
  const shared = {
    pantry: [{ id: "shared-1", name: "Spinach", quantity: "1 bag" }],
    meals: [{ id: "shared-meal", name: "Tomato soup", category: "soup", description: "Shared copy" }],
    groceries: [{ id: "shared-grocery", name: "Oats", category: "Pantry", selected: true }],
    prefs: { store: "Aldi", weeklyBudget: 75 },
    mealPlan: { "2026-12-14": { name: "Shared dinner" } },
    foodUses: [{ id: "shared-use", itemName: "Apples" }],
  };
  const local = {
    pantry: [
      { id: "local-duplicate", name: "Spinach", quantity: "2 bags" },
      { id: "local-new", name: "Carrots", quantity: "4" },
    ],
    meals: [
      { id: "local-duplicate-meal", name: "Tomato soup", category: "soup", description: "Local copy" },
      { id: "local-new-meal", name: "Carrot soup", category: "soup" },
    ],
    groceries: [
      { id: "local-duplicate-grocery", name: "Oats", category: "Pantry", selected: false },
      { id: "local-new-grocery", name: "Soap", category: "Household", selected: true },
    ],
    prefs: { store: "Target", weeklyBudget: 42 },
    mealPlan: { "2026-12-14": { name: "Local dinner" }, "2026-12-15": { name: "Local Tuesday" } },
    foodUses: [{ id: "local-use", itemName: "Bananas" }],
  };

  const merged = mergeHouseholdState(local, shared);
  assert.equal((merged.pantry as Array<{ name: string }>).length, 2);
  assert.equal((merged.pantry as Array<{ quantity: string }>)[0].quantity, "1 bag");
  assert.equal((merged.meals as Array<{ description: string }>)[0].description, "Shared copy");
  assert.equal((merged.groceries as Array<{ selected: boolean }>)[0].selected, true);
  assert.deepEqual(merged.prefs, { store: "Aldi", weeklyBudget: 75 });
  assert.equal((merged.mealPlan as Record<string, { name: string }>)["2026-12-14"].name, "Shared dinner");
  assert.equal((merged.mealPlan as Record<string, { name: string }>)["2026-12-15"].name, "Local Tuesday");
  assert.equal((merged.foodUses as unknown[]).length, 2);
});

test("household state shape requires the shared app collections and budget", () => {
  assert.equal(hasHouseholdStateShape({
    pantry: [],
    meals: [],
    groceries: [],
    prefs: { store: "Aldi", weeklyBudget: 75 },
  }), true);
  assert.equal(hasHouseholdStateShape({ pantry: [], meals: [], groceries: [], prefs: { store: "Aldi" } }), false);
  assert.equal(hasHouseholdStateShape(null), false);
});

test("recovery merges keep local edits while preserving shared-only records", () => {
  const merged = mergeHouseholdStatePreferLocal(
    {
      pantry: [{ id: "local", name: "Spinach", category: "Produce", quantity: "2 bags" }],
      meals: [],
      groceries: [{ id: "local-grocery", name: "Oats", category: "Pantry", selected: true }],
      prefs: { store: "Aldi", weeklyBudget: 80 },
      mealPlan: { "2026-12-14": { name: "Local dinner" } },
    },
    {
      pantry: [
        { id: "shared", name: "Spinach", category: "Produce", quantity: "1 bag" },
        { id: "shared-new", name: "Carrots", category: "Produce", quantity: "4" },
      ],
      meals: [],
      groceries: [{ id: "shared-grocery", name: "Oats", category: "Pantry", selected: false }],
      prefs: { store: "Target", weeklyBudget: 45 },
      mealPlan: { "2026-12-14": { name: "Shared dinner" } },
    },
  );
  assert.equal((merged.pantry as Array<{ quantity: string }>)[0].quantity, "2 bags");
  assert.equal((merged.pantry as Array<{ name: string }>).some(item => item.name === "Carrots"), true);
  assert.equal((merged.groceries as Array<{ selected: boolean }>)[0].selected, true);
  assert.deepEqual(merged.prefs, { store: "Aldi", weeklyBudget: 80 });
  assert.equal((merged.mealPlan as Record<string, { name: string }>)["2026-12-14"].name, "Local dinner");
});

test("celebrations merge by key and keep every member's seen marks", () => {
  const event = { key: "level-up:3", kind: "level-up", scale: "big", message: "Level 3", occurredAt: "2026-12-14T10:00:00Z" };
  const local = { pantry: [], meals: [], groceries: [], celebrations: [{ ...event, seenBy: ["me"] }] };
  const shared = { pantry: [], meals: [], groceries: [], celebrations: [{ ...event, seenBy: ["partner"] }, { ...event, key: "match:2026-12-14:dinners:x", seenBy: [] }] };
  for (const merged of [mergeHouseholdState(local, shared), mergeHouseholdStatePreferLocal(local, shared)]) {
    const celebrations = merged.celebrations as Array<{ key: string; seenBy: string[] }>;
    assert.equal(celebrations.length, 2);
    assert.deepEqual(celebrations.find((item) => item.key === "level-up:3")?.seenBy.sort(), ["me", "partner"]);
  }
});

test("households saved before savings features load with safe defaults", () => {
  const legacy = {
    pantry: [{ id: "p", name: "Rice", category: "Pantry" }],
    meals: [],
    groceries: [],
    prefs: { store: "Aldi", weeklyBudget: 70 },
    purchases: [{ id: "trip", purchasedAt: "2026-12-01" }],
  };
  const expectEmpty = (data: Record<string, unknown> | null) => {
    assert.ok(data);
    for (const key of ["cheaperSwaps", "savingsGoals", "hiddenStarterMealIds", "celebrations", "foodUses", "mealsMade", "overbuyAvoided"]) {
      assert.deepEqual(data[key], [], key);
    }
    assert.equal(data.bestNoWasteStreak, 0);
    assert.equal(data.demoSession, null);
    assert.deepEqual(data.mealPlan, {});
    assert.equal((data.purchases as unknown[]).length, 1);
    assert.deepEqual(data.prefs, { store: "Aldi", weeklyBudget: 70 });
  };
  expectEmpty(normalizeHouseholdData(legacy));
  expectEmpty(normalizeHouseholdData(mergeHouseholdState(legacy, legacy)));
  expectEmpty(normalizeHouseholdData(mergeHouseholdStatePreferLocal(legacy, legacy)));
  assert.equal(normalizeHouseholdData({ pantry: [], meals: [] }), null);
});

test("price history from two phones keeps one entry per item with the newest price", () => {
  const local = { pantry: [], meals: [], groceries: [], prefs: { store: "x", weeklyBudget: 80 },
    priceHistory: [{ key: "spinach", name: "Spinach", lastPrice: 2.99, lastPaidAt: "2026-12-14", prices: [{ price: 2.99, paidAt: "2026-12-14" }] }] };
  const shared = { ...local,
    priceHistory: [{ key: "spinach", name: "Spinach", lastPrice: 3.49, lastPaidAt: "2026-12-01", prices: [{ price: 3.49, paidAt: "2026-12-01" }] }] };
  const merged = mergeHouseholdState(local, shared).priceHistory as { lastPrice: number; prices: unknown[] }[];
  assert.equal(merged.length, 1);
  assert.equal(merged[0].lastPrice, 2.99);
  assert.equal(merged[0].prices.length, 2);
  assert.deepEqual(normalizeHouseholdData({ pantry: [], meals: [], groceries: [] })?.priceHistory, []);
});

test("the household's list of stores survives loading and merging", () => {
  const data = { pantry: [], meals: [], groceries: [], prefs: { store: "Target", weeklyBudget: 80, stores: ["Target", "Costco", 7, ""] } };
  assert.deepEqual(normalizeHouseholdData(data)?.prefs, { store: "Target", weeklyBudget: 80, stores: ["Target", "Costco"] });
  const merged = normalizeHouseholdData(mergeHouseholdState(data, { ...data, prefs: { store: "Target", weeklyBudget: 80 } }));
  assert.deepEqual((merged?.prefs as { stores?: string[] }).stores, ["Target", "Costco"]);
});

test("remembered receipt names merge, newest fix winning", () => {
  const base = { pantry: [], meals: [], groceries: [], prefs: { store: "Target", weeklyBudget: 90 } };
  const merged = mergeHouseholdState(
    { ...base, receiptNames: [{ key: "target|#288080004", name: "Organic bananas", learnedAt: "2026-12-21T00:00:00.000Z" }, { key: "target|lacroix lime", name: "Sparkling water", learnedAt: "2026-12-20T00:00:00.000Z" }] },
    { ...base, receiptNames: [{ key: "target|#288080004", name: "Bananas", learnedAt: "2026-12-01T00:00:00.000Z" }] },
  ) as { receiptNames: { key: string; name: string }[] };
  assert.deepEqual(merged.receiptNames.map((entry) => entry.name).sort(), ["Organic bananas", "Sparkling water"]);
  assert.deepEqual(normalizeHouseholdData({ ...base })?.receiptNames, []);
});

test("store jobs survive loading, and unknown jobs are dropped", () => {
  const data = { pantry: [], meals: [], groceries: [], prefs: { store: "Aldi", weeklyBudget: 80, stores: ["Aldi", "Costco", "Target"], storeRoles: { costco: "bulk", target: "household", kroger: "boss" } } };
  assert.deepEqual((normalizeHouseholdData(data)?.prefs as { storeRoles?: unknown } | undefined)?.storeRoles, { costco: "bulk", target: "household" });
});
