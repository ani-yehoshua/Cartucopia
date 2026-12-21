import assert from 'node:assert/strict';
import { test } from 'node:test';
import { learnReceiptNames, rememberedName, storeItemSearchUrl, storeKey } from './receipt-names.ts';

test('store names that are the same shop share a key', () => {
  assert.equal(storeKey('Target Store T-2345'), 'target');
  assert.equal(storeKey('TARGET'), 'target');
  assert.equal(storeKey("Trader Joe's #552"), 'trader joes');
  assert.equal(storeKey('Whole Foods Market'), 'whole foods');
});

test('a fixed name is remembered by item number, then by printed text', () => {
  const learned = learnReceiptNames([], 'Target', [
    { name: 'Organic bananas', suggestedName: 'Gg org bnna', receiptText: 'GG ORG BNNA', itemNumber: '288-08-0004' },
    { name: 'Paper towels', suggestedName: 'Paper towels', receiptText: 'UP&UP PAPER TWL', itemNumber: '084-06-0123' },
    { name: 'Sparkling water', suggestedName: 'Lacroix', receiptText: 'LACROIX LIME' },
  ], '2026-12-21T12:00:00.000Z');
  assert.equal(learned.length, 3, 'item number + text for the bananas, text for the water, nothing for an unchanged line');
  assert.equal(rememberedName(learned, 'TARGET STORE T-0001', { itemNumber: '288080004', receiptText: 'something else' }), 'Organic bananas');
  assert.equal(rememberedName(learned, 'Target', { receiptText: 'GG  ORG BNNA' }), 'Organic bananas');
  assert.equal(rememberedName(learned, 'Target', { receiptText: 'lacroix lime' }), 'Sparkling water');
  assert.equal(rememberedName(learned, 'Costco', { itemNumber: '288-08-0004' }), undefined, 'names stay with their store');
  assert.equal(rememberedName(learned, 'Target', { receiptText: 'UP&UP PAPER TWL' }), undefined);
});

test('a newer fix replaces the old one', () => {
  const first = learnReceiptNames([], 'Target', [{ name: 'Bananas', suggestedName: 'Bnna', itemNumber: '288-08-0004' }], '2026-12-01T00:00:00.000Z');
  const second = learnReceiptNames(first, 'Target', [{ name: 'Organic bananas', suggestedName: 'Bananas', itemNumber: '288-08-0004' }], '2026-12-21T00:00:00.000Z');
  assert.equal(second.length, 1);
  assert.equal(rememberedName(second, 'Target', { itemNumber: '288-08-0004' }), 'Organic bananas');
});

test('Target lines link to a Target search for their item number', () => {
  assert.equal(storeItemSearchUrl('Target', '288-08-0004'), 'https://www.target.com/s?searchTerm=288-08-0004');
  assert.equal(storeItemSearchUrl('Safeway', '288-08-0004'), undefined);
  assert.equal(storeItemSearchUrl('Target', ''), undefined);
});
