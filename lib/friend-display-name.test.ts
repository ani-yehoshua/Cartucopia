import assert from 'node:assert/strict';
import test from 'node:test';
import { displayNameFor } from './server/friend-policy.ts';

test('a chosen display name wins over name and username', () => {
  assert.equal(displayNameFor({ displayName: 'Lauren R.', firstName: 'Lauren', lastName: 'Rivera', username: 'lauren' }), 'Lauren R.');
});

test('an empty or blank display name falls back to first and last name, then the username', () => {
  assert.equal(displayNameFor({ displayName: '  ', firstName: 'Lauren', lastName: 'Rivera', username: 'lauren' }), 'Lauren Rivera');
  assert.equal(displayNameFor({ displayName: null, username: 'lauren' }), 'lauren');
});
