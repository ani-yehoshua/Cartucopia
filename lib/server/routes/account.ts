import "server-only";
import { and, asc, eq, ne } from "drizzle-orm";
import {
  db,
  householdMembersTable,
  householdsTable,
  householdStateTable,
  mealPhotoUploadsTable,
  receiptUploadsTable,
  usersTable,
} from "@/lib/server/db";
import { route } from "@/lib/server/http";
import {
  MEAL_PHOTO_BUCKET,
  PUBLIC_PHOTO_BUCKET,
  RECEIPT_PHOTO_BUCKET,
  removeStoredFiles,
} from "@/lib/server/storage";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

// Photos people added to their own meals or imported with a recipe link live in
// the public bucket and are only referenced from the household's shared state.
const PUBLIC_PHOTO_PATH = /cartucopia\/(?:meal-photos|imported-recipes)\/[0-9a-f-]{36}\.(?:jpg|png|webp)/g;

/**
 * DELETE /account
 *
 * App Store guideline 5.1.1(v): people who can create an account in the app must
 * be able to delete it there. This removes the sign-in and everything that is
 * only theirs. A shared household is never taken away from the people still in
 * it: it passes to the longest-standing remaining member first. A household with
 * nobody left is deleted, along with its kept receipts and photos.
 */
export const deleteAccount = route(async (req, res): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Please sign in to delete your account." });
    return;
  }
  const userId = req.user.id;

  try {
    // 1. Hand over or mark for deletion, and note which files to clean up.
    const files = await db.transaction(async (tx) => {
      const mealPhotos = (await tx
        .select({ objectPath: mealPhotoUploadsTable.objectPath })
        .from(mealPhotoUploadsTable)
        .where(eq(mealPhotoUploadsTable.userId, userId))).map((row) => row.objectPath);
      const receipts: string[] = [];
      const publicPhotos: string[] = [];
      let emptyHouseholdId: string | null = null;

      const [membership] = await tx
        .select({ householdId: householdMembersTable.householdId, role: householdMembersTable.role })
        .from(householdMembersTable)
        .where(eq(householdMembersTable.userId, userId))
        .limit(1);

      if (membership) {
        const householdId = membership.householdId;
        const [nextMember] = await tx
          .select({ userId: householdMembersTable.userId })
          .from(householdMembersTable)
          .where(and(eq(householdMembersTable.householdId, householdId), ne(householdMembersTable.userId, userId)))
          .orderBy(asc(householdMembersTable.joinedAt))
          .limit(1);

        if (nextMember) {
          // The household is tied to its creator; move it so it outlives this account.
          await tx.update(householdsTable).set({ createdBy: nextMember.userId }).where(eq(householdsTable.id, householdId));
          if (membership.role === "owner") {
            await tx
              .update(householdMembersTable)
              .set({ role: "owner" })
              .where(and(eq(householdMembersTable.householdId, householdId), eq(householdMembersTable.userId, nextMember.userId)));
          }
          // Receipts this person kept go with their account.
          receipts.push(...(await tx
            .select({ objectPath: receiptUploadsTable.objectPath })
            .from(receiptUploadsTable)
            .where(eq(receiptUploadsTable.userId, userId))).map((row) => row.objectPath));
        } else {
          // Last one out: the household and everything in it is deleted after the sign-in.
          receipts.push(...(await tx
            .select({ objectPath: receiptUploadsTable.objectPath })
            .from(receiptUploadsTable)
            .where(eq(receiptUploadsTable.householdId, householdId))).map((row) => row.objectPath));
          const [state] = await tx
            .select({ data: householdStateTable.data })
            .from(householdStateTable)
            .where(eq(householdStateTable.householdId, householdId))
            .limit(1);
          publicPhotos.push(...new Set(JSON.stringify(state?.data ?? {}).match(PUBLIC_PHOTO_PATH) ?? []));
          emptyHouseholdId = householdId;
        }
      }
      return { mealPhotos, receipts, publicPhotos, emptyHouseholdId };
    });

    // 2. Delete the sign-in. A database trigger then deletes the app's user row,
    //    and its foreign keys remove posts, comments, friends, votes and the rest.
    const { error } = await createSupabaseAdminClient().auth.admin.deleteUser(userId);
    if (error && error.status !== 404) throw error;
    // Already gone (a repeat request from a stale session): make sure no app row lingers.
    if (error) await db.delete(usersTable).where(eq(usersTable.id, userId));
    // Usually already gone with its creator; this covers a household created by someone who left.
    if (files.emptyHouseholdId) await db.delete(householdsTable).where(eq(householdsTable.id, files.emptyHouseholdId));

    // 3. Files last: the account is already gone, so a storage hiccup only
    //    leaves unreachable files behind rather than a half-deleted account.
    const cleanup = await Promise.allSettled([
      removeStoredFiles(MEAL_PHOTO_BUCKET, files.mealPhotos),
      removeStoredFiles(RECEIPT_PHOTO_BUCKET, files.receipts),
      removeStoredFiles(PUBLIC_PHOTO_BUCKET, files.publicPhotos),
    ]);
    for (const result of cleanup) {
      if (result.status === "rejected") req.log.warn({ err: result.reason, userId }, "Account file cleanup incomplete");
    }

    res.sendStatus(204);
  } catch (error) {
    req.log.error({ err: error, userId }, "Account deletion failed");
    res.status(500).json({ error: "We couldn't delete your account just now. Nothing was removed; please try again." });
  }
});
