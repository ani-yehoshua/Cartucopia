import test from "node:test";
import assert from "node:assert/strict";
import { canAccessFriendContent } from "./friend-policy.ts";

test("accepted friends can read private posts across separate households", () => {
  const relationship = {
    requesterUserId: "lauren-account",
    recipientUserId: "friend-account",
    status: "accepted",
  };

  assert.equal(
    canAccessFriendContent("lauren-account", "friend-account", [relationship]),
    true,
  );
  assert.equal(
    canAccessFriendContent("friend-account", "lauren-account", [relationship]),
    true,
  );
});

test("a household member without an accepted friendship cannot read a post", () => {
  const acceptedFriendship = {
    requesterUserId: "lauren-account",
    recipientUserId: "friend-account",
    status: "accepted",
  };

  assert.equal(
    canAccessFriendContent("lauren-account", "josh-account", [acceptedFriendship]),
    false,
  );
});

test("pending requests do not grant private post access", () => {
  const pendingRequest = {
    requesterUserId: "lauren-account",
    recipientUserId: "friend-account",
    status: "pending",
  };

  assert.equal(
    canAccessFriendContent("friend-account", "lauren-account", [pendingRequest]),
    false,
  );
});

test("authors can always read their own private posts", () => {
  assert.equal(canAccessFriendContent("lauren-account", "lauren-account", []), true);
});
