export type AcceptedFriendship = {
  requesterUserId: string;
  recipientUserId: string;
  status: "pending" | "accepted";
};

export function canAccessFriendContent(
  requesterUserId: string,
  authorUserId: string,
  relationships: AcceptedFriendship[],
): boolean {
  if (requesterUserId === authorUserId) return true;
  return relationships.some((relationship) =>
    relationship.status === "accepted" &&
    ((relationship.requesterUserId === requesterUserId &&
      relationship.recipientUserId === authorUserId) ||
      (relationship.requesterUserId === authorUserId &&
        relationship.recipientUserId === requesterUserId)),
  );
}

export function normalizeUsername(value: string): string {
  return value.trim().toLocaleLowerCase();
}

export function displayNameFor(user: {
  displayName?: string | null;
  firstName?: string | null;
  lastName?: string | null;
  email?: string | null;
  username?: string | null;
}): string {
  return user.displayName?.trim() ||
    [user.firstName, user.lastName].filter(Boolean).join(" ") ||
    user.username ||
    user.email?.split("@")[0] ||
    "Home cook";
}
