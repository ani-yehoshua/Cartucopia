import "server-only";
import type { ApiRequest, ApiResponse } from "@/lib/server/http";
import { and, eq, or } from "drizzle-orm";
import {
  db,
  friendConnectionsTable,
} from "@/lib/server/db";
import { canAccessFriendContent } from "@/lib/server/friend-policy";

export function requireUserId(req: ApiRequest, res: ApiResponse): string | null {
  if (!req.user) {
    res.status(401).json({ error: "Please sign in to use friends." });
    return null;
  }
  return req.user.id;
}

export async function acceptedFriendIds(userId: string): Promise<string[]> {
  const relationships = await db
    .select()
    .from(friendConnectionsTable)
    .where(
      and(
        eq(friendConnectionsTable.status, "accepted"),
        or(
          eq(friendConnectionsTable.requesterUserId, userId),
          eq(friendConnectionsTable.recipientUserId, userId),
        ),
      ),
    );
  return relationships.map((relationship) =>
    relationship.requesterUserId === userId
      ? relationship.recipientUserId
      : relationship.requesterUserId,
  );
}

export async function canAccessUserContent(
  requesterUserId: string,
  authorUserId: string,
): Promise<boolean> {
  if (requesterUserId === authorUserId) return true;
  const relationships = await db
    .select({
      requesterUserId: friendConnectionsTable.requesterUserId,
      recipientUserId: friendConnectionsTable.recipientUserId,
      status: friendConnectionsTable.status,
    })
    .from(friendConnectionsTable)
    .where(
      and(
        eq(friendConnectionsTable.status, "accepted"),
        or(
          and(
            eq(friendConnectionsTable.requesterUserId, requesterUserId),
            eq(friendConnectionsTable.recipientUserId, authorUserId),
          ),
          and(
            eq(friendConnectionsTable.requesterUserId, authorUserId),
            eq(friendConnectionsTable.recipientUserId, requesterUserId),
          ),
        ),
      ),
    );
  return canAccessFriendContent(requesterUserId, authorUserId, relationships);
}
