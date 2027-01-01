import assert from 'node:assert/strict';
import test from 'node:test';
import { combineQuantities, matchExisting, nameWithQuantity, parseListLine, parseListText, quantityLabel, sharedLinkFrom } from './list-import.ts';

const simple = (text: string) => parseListText(text).map((row) => ({ name: row.name, qty: quantityLabel(row), category: row.category }));

test('strips bullets, checkboxes and numbering from a Notes-style list', () => {
  const rows = simple(`Groceries:
- bananas
• Greek yogurt
* [ ] paper towels
[x] eggs
1. olive oil
☐ spinach
✅ sourdough`);
  assert.deepEqual(rows.map((row) => row.name), ['Bananas', 'Greek yogurt', 'Paper towels', 'Eggs', 'Olive oil', 'Spinach', 'Sourdough']);
  assert.deepEqual(rows.map((row) => row.category), ['Produce', 'Dairy', 'Household', 'Dairy', 'Pantry', 'Produce', 'Bakery']);
});

test('reads quantities and units in the usual places', () => {
  assert.deepEqual(simple('2 lbs chicken'), [{ name: 'Chicken', qty: '2 lb', category: 'Protein' }]);
  assert.deepEqual(simple('milk x2'), [{ name: 'Milk', qty: '2', category: 'Dairy' }]);
  assert.deepEqual(simple('½ gallon milk'), [{ name: 'Milk', qty: '½ gallon', category: 'Dairy' }]);
  assert.deepEqual(simple('3 cans chickpeas'), [{ name: 'Chickpeas', qty: '3 cans', category: 'Protein' }]);
  assert.deepEqual(simple('a dozen eggs'), [{ name: 'Eggs', qty: '12', category: 'Dairy' }]);
  assert.deepEqual(simple('apples (6)'), [{ name: 'Apples', qty: '6', category: 'Produce' }]);
  assert.deepEqual(simple('1.5kg rice'), [{ name: 'Rice', qty: '1½ kg', category: 'Pantry' }]);
  assert.deepEqual(simple('coffee'), [{ name: 'Coffee', qty: '', category: 'Pantry' }]);
});

test('splits comma-separated items but keeps descriptive commas together', () => {
  assert.deepEqual(simple('milk, eggs, bread').map((row) => row.name), ['Milk', 'Eggs', 'Bread']);
  assert.deepEqual(simple('2 lbs chicken thighs, boneless, lemons').map((row) => row.name), ['Chicken thighs, boneless', 'Lemons']);
});

test('merges duplicates inside the paste and adds their amounts', () => {
  const rows = parseListText('2 bananas\nBanana\n3 bananas\nmilk\nMilk');
  assert.equal(rows.length, 2);
  assert.equal(rows[0].name, 'Bananas');
  assert.equal(rows[0].amount, 5);
  assert.equal(rows[0].mergedLines, 3);
  assert.equal(rows[1].mergedLines, 2);
});

test('flags rows that match existing items without confusing different foods', () => {
  const rows = matchExisting(parseListText('banana\nmilk\ntomatoes'), [
    { id: 'g1', name: 'Bananas' },
    { id: 'g2', name: 'Oat milk' },
    { id: 'g3', name: 'Tomato (2 lb)' },
  ]);
  assert.equal(rows[0].mergeWith?.id, 'g1');
  assert.equal(rows[1].mergeWith, undefined);
  assert.equal(rows[2].mergeWith?.id, 'g3');
});

test('combines pantry quantities when the units agree', () => {
  assert.equal(combineQuantities('2 cans', { amount: 1, unit: 'can' }), '3 cans');
  assert.equal(combineQuantities('3', { amount: 2, unit: '' }), '5');
  assert.equal(combineQuantities('1 bag', { amount: 2, unit: 'lb' }), '1 bag + 2 lb');
  assert.equal(combineQuantities('½ loaf', { amount: null, unit: '' }), '½ loaf');
});

test('ignores empty lines, headings and stray symbols', () => {
  assert.deepEqual(parseListText('\n\nPRODUCE:\n---\n\n  \n'), []);
  assert.equal(parseListLine('   '), null);
});

test('tells a shared recipe link apart from a shared list', () => {
  assert.equal(sharedLinkFrom('Check this out! https://www.tiktok.com/@cook/video/123'), 'https://www.tiktok.com/@cook/video/123');
  assert.equal(sharedLinkFrom('milk\neggs\nbread\nhttps://example.com/x\nbutter\nflour'), null);
  assert.equal(sharedLinkFrom('milk, eggs'), null);
});

test('a name that starts with "a" or "an" keeps its first letter', () => {
  assert.equal(parseListLine('Ant killing stuff')?.name, 'Ant killing stuff');
  assert.equal(parseListLine('Apples')?.name, 'Apples');
  assert.equal(parseListLine('Anchovies')?.name, 'Anchovies');
  assert.equal(parseListLine('a dozen eggs')?.name, 'Eggs');
  assert.equal(parseListLine('2x milk')?.name, 'Milk');
  assert.equal(parseListLine('1.5kg rice')?.name, 'Rice');
});

test('Apple Notes checkboxes and line separators are tidied, and a count of one adds nothing to a name', () => {
  assert.deepEqual(parseListText('\uFFFC Agave\u2028\uFFFCAvocado oil\n▢ Apples').map((row) => row.name), ['Agave', 'Avocado oil', 'Apples']);
  assert.equal(nameWithQuantity('Agave', '1'), 'Agave');
  assert.equal(nameWithQuantity('Chicken', '2 lb'), 'Chicken (2 lb)');
});
