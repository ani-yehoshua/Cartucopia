import assert from "node:assert/strict";
import { test } from "node:test";
import { hasHouseholdStateShape, mergeHouseholdState, mergeHouseholdStatePreferLocal } from "./household-data.ts";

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
