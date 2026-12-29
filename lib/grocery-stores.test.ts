import assert from 'node:assert/strict';
import test from 'node:test';
import { addToStoreList, groupByStore, householdStores, prefsForStores, storeForNew, storeOf, storeRole, type StoreGrocery } from './grocery-stores.ts';

const item = (id: string, name: string, extra: Partial<StoreGrocery> = {}): StoreGrocery => ({
  id, name, category: 'Other', priceEstimate: 3, selected: false, checked: false, ...extra,
});
let next = 0;
const make = (fields: { name: string; category: string; store: string }): StoreGrocery =>
  item(`new-${++next}`, fields.name, { category: fields.category, store: fields.store, selected: true });

test('household stores keep the usual store first and drop duplicates and blanks', () => {
  assert.deepEqual(householdStores({ store: 'Target' }), ['Target']);
  assert.deepEqual(householdStores({ store: 'Target', stores: ['target', ' Costco ', '', 'Aldi'] }), ['Target', 'Costco', 'Aldi']);
  assert.deepEqual(prefsForStores({ store: 'Target', weeklyBudget: 80 }, ['Costco', 'Target']), { store: 'Costco', stores: ['Costco', 'Target'], storeRoles: {}, weeklyBudget: 80 });
});

test('an item with no store, or "usual", is bought at the usual store', () => {
  const prefs = { store: 'Target', stores: ['Target', 'Costco'] };
  assert.equal(storeOf({}, prefs), 'Target');
  assert.equal(storeOf({ store: 'usual' }, prefs), 'Target');
  assert.equal(storeOf({ store: 'Costco' }, prefs), 'Costco');
});

test('typing items adds them to that store, reusing ones already on file', () => {
  const groceries = [item('a', 'Bananas', { store: 'Target' }), item('b', 'Paper towels', { store: 'Target', purchasedAt: '2026-12-01' })];
  const result = addToStoreList(groceries, 'banana, 2 lb chicken thighs\npaper towels', 'Costco', make);
  assert.deepEqual(result.added, ['Bananas', 'Chicken thighs (2 lb)', 'Paper towels']);
  const byName = Object.fromEntries(result.groceries.map((g) => [g.name, g]));
  assert.equal(result.groceries.length, 3);
  assert.equal(byName.Bananas.store, 'Costco');
  assert.equal(byName.Bananas.selected, true);
  assert.equal(byName['Paper towels'].purchasedAt, undefined);
  assert.equal(byName['Chicken thighs (2 lb)'].category, 'Protein');
  assert.equal(byName['Chicken thighs (2 lb)'].store, 'Costco');
});

test('blank input changes nothing', () => {
  const groceries = [item('a', 'Bananas')];
  assert.equal(addToStoreList(groceries, '  ', 'Target', make).groceries, groceries);
});

test('the list groups by store in the household order, with other stores after', () => {
  const prefs = { store: 'Target', stores: ['Target', 'Costco'] };
  const groups = groupByStore([item('a', 'Milk', { store: 'Costco' }), item('b', 'Eggs'), item('c', 'Bread', { store: 'Aldi' })], prefs);
  assert.deepEqual(groups.map((group) => [group.store, group.items.map((g) => g.name)]), [['Target', ['Eggs']], ['Costco', ['Milk']], ['Aldi', ['Bread']]]);
});

test('stores keep their errand-route order, and each has a job', () => {
  const prefs = prefsForStores({ store: 'Aldi', weeklyBudget: 80 }, ['Costco', 'Aldi', 'Target', 'Kroger'], 'Aldi', { costco: 'bulk', target: 'household', kroger: 'backup' });
  assert.deepEqual(householdStores(prefs), ['Costco', 'Aldi', 'Target', 'Kroger']);
  assert.equal(prefs.store, 'Aldi');
  assert.equal(storeRole(prefs, 'Aldi'), 'main');
  assert.equal(storeRole(prefs, 'Kroger'), 'backup');
  assert.equal(storeForNew(prefs, 'Household'), 'Target');
  assert.equal(storeForNew(prefs, 'Produce'), 'Aldi');
  assert.deepEqual(groupByStore([], prefs).map((group) => group.store), ['Costco', 'Aldi', 'Target', 'Kroger']);
});
