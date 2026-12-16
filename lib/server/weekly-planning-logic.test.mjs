import assert from "node:assert/strict";
import test from "node:test";
import { isUnanimousMatch } from "./weekly-planning-logic.ts";

test("a match requires at least two household members and unanimous yes votes", () => {
  assert.equal(isUnanimousMatch(2, [true, true]), true);
  assert.equal(isUnanimousMatch(1, [true]), false);
  assert.equal(isUnanimousMatch(2, [true]), false);
  assert.equal(isUnanimousMatch(2, [true, false]), false);
  assert.equal(isUnanimousMatch(3, [true, true]), false);
});
