import "server-only";
import { route, type ApiRequest, type ApiResponse } from "@/lib/server/http";
import { createHash, randomBytes } from "node:crypto";
import { and, asc, eq, gt, inArray, isNull, ne, sql } from "drizzle-orm";
import {
  CreateHouseholdBody,
  CreateHouseholdInviteBody,
  CreateHouseholdInviteResponse,
  CreateHouseholdResponse,
  GetHouseholdResponse,
  GetHouseholdStateResponse,
  JoinHouseholdBody,
  JoinHouseholdResponse,
  LeaveHouseholdBody,
  LeaveHouseholdResponse,
  UpdateHouseholdStateBody,
  UpdateHouseholdStateResponse,
} from "@/lib/api/zod";
import {
  db,
  householdInvitesTable,
  householdMembersTable,
  householdsTable,
  householdStateTable,
  receiptUploadsTable,
  weeklyPlanningSessionsTable,
  weeklyPlanningVotesTable,
} from "@/lib/server/db";
import { householdInviteEmail, sendEmail } from "@/lib/server/email";
import { PUBLIC_PHOTO_BUCKET, RECEIPT_PHOTO_BUCKET, removeStoredFiles } from "@/lib/server/storage";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
/** Emailed invites per household per day; the copyable link has no such limit. */
const EMAILED_INVITES_PER_DAY = 10;
// Photos people added to meals live in the public bucket, referenced only from shared state.
const PUBLIC_PHOTO_PATH = /cartucopia\/(?:meal-photos|imported-recipes)\/[0-9a-f-]{36}\.(?:jpg|png|webp)/g;

/** The website address invite links point at: CARTUCOPIA_SITE_URL, else the address this request came in on. */
function siteOrigin(req: ApiRequest): string {
  const configured = process.env.CARTUCOPIA_SITE_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "www.cartucopiaapp.com";
  // Dev servers (this computer, or a phone on the same Wi-Fi) answer on plain http.
  const local = /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(host);
  return `${local ? "http" : "https"}://${host}`;
}
const MAX_STATE_BYTES = 1_000_000;

function requireUserId(req: ApiRequest, res: ApiResponse): string | null {
  if (!req.user) {
    res.status(401).json({ error: "Please sign in to access your household." });
    return null;
  }
  return req.user.id;
}

async function membershipFor(userId: string) {
  const [membership] = await db
    .select()
    .from(householdMembersTable)
    .where(eq(householdMembersTable.userId, userId))
    .limit(1);
  return membership;
}

async function householdSummary(householdId: string, userId: string) {
  const [result] = await db
    .select({
      id: householdsTable.id,
      name: householdsTable.name,
      createdAt: householdsTable.createdAt,
      role: householdMembersTable.role,
    })
    .from(householdMembersTable)
    .innerJoin(householdsTable, eq(householdsTable.id, householdMembersTable.householdId))
    .where(and(eq(householdMembersTable.householdId, householdId), eq(householdMembersTable.userId, userId)))
    .limit(1);
  if (!result) return null;

  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(householdMembersTable)
    .where(eq(householdMembersTable.householdId, householdId));
  return { ...result, memberCount: count };
}

function hasSharedAppState(data: Record<string, unknown>): boolean {
  if (!Array.isArray(data.pantry) || !Array.isArray(data.meals) || !Array.isArray(data.groceries)) {
    return false;
  }
  if (!data.prefs || typeof data.prefs !== "object" || Array.isArray(data.prefs)) return false;
  const prefs = data.prefs as Record<string, unknown>;
  return typeof prefs.store === "string" &&
    typeof prefs.weeklyBudget === "number" &&
    Number.isFinite(prefs.weeklyBudget) &&
    prefs.weeklyBudget >= 0;
}

function isUniqueViolation(error: unknown): boolean {
  return !!error && typeof error === "object" && "code" in error && error.code === "23505";
}

export const getHousehold = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const membership = await membershipFor(userId);
  if (!membership) {
    res.json(GetHouseholdResponse.parse({ household: null }));
    return;
  }
  const household = await householdSummary(membership.householdId, userId);
  res.json(GetHouseholdResponse.parse({ household }));
});

export const createHousehold = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const parsed = CreateHouseholdBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (await membershipFor(userId)) {
    res.status(409).json({ error: "You already belong to a household." });
    return;
  }

  try {
    const created = await db.transaction(async (tx) => {
      const [household] = await tx
        .insert(householdsTable)
        .values({ name: parsed.data.name.trim(), createdBy: userId })
        .returning();
      await tx.insert(householdMembersTable).values({
        householdId: household.id,
        userId,
        role: "owner",
      });
      await tx.insert(householdStateTable).values({ householdId: household.id });
      return household;
    });
    const summary = await householdSummary(created.id, userId);
    res.status(201).json(CreateHouseholdResponse.parse({ household: summary }));
  } catch (error) {
    if (isUniqueViolation(error)) {
      res.status(409).json({ error: "You already belong to a household." });
      return;
    }
    req.log.error({ err: error }, "Household creation failed");
    res.status(500).json({ error: "We couldn't create that household. Please try again." });
  }
});

export const createHouseholdInvite = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const membership = await membershipFor(userId);
  if (!membership) {
    res.status(403).json({ error: "Create or join a household before inviting someone." });
    return;
  }

  const parsed = CreateHouseholdInviteBody.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "That email address doesn't look right. Check it and try again." });
    return;
  }
  const email = parsed.data.email?.trim().toLowerCase();

  const inviteCode = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  const codeHash = createHash("sha256").update(inviteCode).digest("hex");
  try {
    let emailedToday = 0;
    if (email) {
      [{ count: emailedToday }] = await db
        .select({ count: sql<number>`count(*)::int` })
        .from(householdInvitesTable)
        .where(and(
          eq(householdInvitesTable.householdId, membership.householdId),
          sql`${householdInvitesTable.emailedAt} is not null`,
          gt(householdInvitesTable.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000)),
        ));
    }
    const sendThisOne = Boolean(email) && emailedToday < EMAILED_INVITES_PER_DAY;
    await db.insert(householdInvitesTable).values({
      householdId: membership.householdId,
      codeHash,
      createdBy: userId,
      expiresAt,
      // Only that it was emailed (for the daily limit), never the address.
      emailedAt: sendThisOne ? new Date() : null,
    });

    let emailStatus: "sent" | "unavailable" | "failed" | "limit" | undefined;
    if (email && !sendThisOne) emailStatus = "limit";
    else if (email) {
      const [household] = await db
        .select({ name: householdsTable.name })
        .from(householdsTable)
        .where(eq(householdsTable.id, membership.householdId))
        .limit(1);
      const inviter = [req.user?.firstName, req.user?.lastName].filter(Boolean).join(" ") || req.user?.email || "";
      const url = new URL(`${siteOrigin(req)}/`);
      url.searchParams.set("invite", inviteCode);
      const message = householdInviteEmail({ inviter, householdName: household?.name ?? "", url: url.toString(), expiresAt });
      // Replies go to the person who sent the invite.
      emailStatus = await sendEmail({ to: email, ...message, replyTo: req.user?.email ?? undefined });
      if (emailStatus === "failed") req.log.warn({ householdId: membership.householdId }, "Household invite email was not accepted");
    }
    res.status(201).json(CreateHouseholdInviteResponse.parse({ inviteCode, expiresAt, ...(emailStatus ? { emailStatus } : {}) }));
  } catch (error) {
    req.log.error({ err: error }, "Household invite creation failed");
    res.status(500).json({ error: "We couldn't create an invite just now. Please try again." });
  }
});

export const joinHousehold = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const parsed = JoinHouseholdBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a valid household invite code." });
    return;
  }
  const codeHash = createHash("sha256").update(parsed.data.inviteCode.trim()).digest("hex");

  try {
    const result = await db.transaction(async (tx) => {
      const [invite] = await tx
        .select()
        .from(householdInvitesTable)
        .where(eq(householdInvitesTable.codeHash, codeHash))
        .for("update")
        .limit(1);
      if (!invite) return { status: 404 as const, error: "That invite code wasn't found. Check it and try again." };
      if (invite.expiresAt <= new Date()) return { status: 410 as const, error: "That invite has expired. Ask your household member for a new one." };
      if (invite.consumedAt) return { status: 409 as const, error: "That invite has already been used. Ask for a fresh invite." };

      const [currentMembership] = await tx
        .select()
        .from(householdMembersTable)
        .where(eq(householdMembersTable.userId, userId))
        .limit(1);
      if (currentMembership) {
        return {
          status: 409 as const,
          error: currentMembership.householdId === invite.householdId
            ? "You already joined this household."
            : "This account already belongs to another household.",
        };
      }

      await tx.insert(householdMembersTable).values({
        householdId: invite.householdId,
        userId,
        role: "member",
      });
      await tx.update(householdInvitesTable)
        .set({ consumedAt: new Date(), consumedBy: userId })
        .where(eq(householdInvitesTable.id, invite.id));
      return { status: 200 as const, householdId: invite.householdId };
    });

    if (result.status !== 200) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    const household = await householdSummary(result.householdId, userId);
    res.json(JoinHouseholdResponse.parse({ household }));
  } catch (error) {
    if (isUniqueViolation(error)) {
      res.status(409).json({ error: "This account already belongs to a household." });
      return;
    }
    req.log.error({ err: error }, "Household invite acceptance failed");
    res.status(500).json({ error: "We couldn't join that household just now. Please try again." });
  }
});

export const getHouseholdState = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const membership = await membershipFor(userId);
  if (!membership) {
    res.status(403).json({ error: "Join a household to view shared data." });
    return;
  }
  const [state] = await db
    .select()
    .from(householdStateTable)
    .where(eq(householdStateTable.householdId, membership.householdId))
    .limit(1);
  if (!state) {
    res.status(404).json({ error: "Household data hasn't been set up yet." });
    return;
  }
  res.json(GetHouseholdStateResponse.parse(state));
});

export const updateHouseholdState = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const membership = await membershipFor(userId);
  if (!membership) {
    res.status(403).json({ error: "Join a household to save shared data." });
    return;
  }
  const parsed = UpdateHouseholdStateBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (Buffer.byteLength(JSON.stringify(parsed.data.data), "utf8") > MAX_STATE_BYTES) {
    res.status(413).json({ error: "That household update is too large. Please reduce the data and try again." });
    return;
  }
  if (!hasSharedAppState(parsed.data.data)) {
    res.status(400).json({ error: "Shared data must include a pantry, meals, grocery list, and valid budget settings." });
    return;
  }

  const [updated] = await db
    .update(householdStateTable)
    .set({
      data: parsed.data.data,
      initialized: true,
      revision: sql`${householdStateTable.revision} + 1`,
      updatedAt: new Date(),
    })
    .where(and(
      eq(householdStateTable.householdId, membership.householdId),
      eq(householdStateTable.revision, parsed.data.expectedRevision),
    ))
    .returning();
  if (!updated) {
    res.status(409).json({ error: "Someone in your household changed this list first. Reload the latest shared version before saving." });
    return;
  }
  res.json(UpdateHouseholdStateResponse.parse(updated));
});


/**
 * POST /household/leave
 *
 * Lets someone leave their household to start or join another. The kitchen stays
 * with the people still in it (it passes to the longest-standing member); the last
 * one out deletes it, along with its kept receipts and photos.
 */
type LeaveFailure = { status: 404 | 409 | 410; error: string };

export const leaveHousehold = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const parsed = LeaveHouseholdBody.safeParse(req.body ?? {});
  if (!parsed.success) {
    res.status(400).json({ error: "That invite code doesn't look right." });
    return;
  }
  const inviteCode = parsed.data.inviteCode?.trim();

  try {
    const result = await db.transaction(async (tx): Promise<LeaveFailure | { householdDeleted: boolean; joinedId: string | null; receipts: string[]; publicPhotos: string[] }> => {
      const [membership] = await tx
        .select({ householdId: householdMembersTable.householdId, role: householdMembersTable.role })
        .from(householdMembersTable)
        .where(eq(householdMembersTable.userId, userId))
        .for("update")
        .limit(1);
      if (!membership) return { status: 404, error: "You're not in a household right now." };
      const householdId = membership.householdId;

      // Switching households: check the invite before leaving anything behind.
      let invite: typeof householdInvitesTable.$inferSelect | undefined;
      if (inviteCode) {
        const codeHash = createHash("sha256").update(inviteCode).digest("hex");
        [invite] = await tx.select().from(householdInvitesTable).where(eq(householdInvitesTable.codeHash, codeHash)).for("update").limit(1);
        if (!invite) return { status: 404, error: "That invite code wasn't found. Check it and try again." };
        if (invite.householdId === householdId) return { status: 409, error: "That invite is for the household you're already in." };
        if (invite.expiresAt <= new Date()) return { status: 410, error: "That invite has expired. Ask for a new one." };
        if (invite.consumedAt) return { status: 409, error: "That invite has already been used. Ask for a fresh invite." };
      }

      // Their votes no longer count toward this household's matches, and their open invites close.
      await tx.delete(weeklyPlanningVotesTable).where(and(
        eq(weeklyPlanningVotesTable.userId, userId),
        inArray(
          weeklyPlanningVotesTable.sessionId,
          tx.select({ id: weeklyPlanningSessionsTable.id }).from(weeklyPlanningSessionsTable).where(eq(weeklyPlanningSessionsTable.householdId, householdId)),
        ),
      ));
      await tx.delete(householdInvitesTable).where(and(
        eq(householdInvitesTable.householdId, householdId),
        eq(householdInvitesTable.createdBy, userId),
        isNull(householdInvitesTable.consumedAt),
      ));
      await tx.delete(householdMembersTable).where(and(eq(householdMembersTable.householdId, householdId), eq(householdMembersTable.userId, userId)));

      const [nextMember] = await tx
        .select({ userId: householdMembersTable.userId })
        .from(householdMembersTable)
        .where(and(eq(householdMembersTable.householdId, householdId), ne(householdMembersTable.userId, userId)))
        .orderBy(asc(householdMembersTable.joinedAt))
        .limit(1);

      if (nextMember) {
        // The household row is tied to its creator's account; move it so it can't vanish with them later.
        await tx.update(householdsTable).set({ createdBy: nextMember.userId })
          .where(and(eq(householdsTable.id, householdId), eq(householdsTable.createdBy, userId)));
        if (membership.role === "owner") {
          await tx.update(householdMembersTable).set({ role: "owner" })
            .where(and(eq(householdMembersTable.householdId, householdId), eq(householdMembersTable.userId, nextMember.userId)));
        }
      }
      let receipts: string[] = [];
      let publicPhotos: string[] = [];
      if (!nextMember) {
        // Last one out: note the stored files, then delete the household (its rows cascade).
        receipts = (await tx
          .select({ objectPath: receiptUploadsTable.objectPath })
          .from(receiptUploadsTable)
          .where(eq(receiptUploadsTable.householdId, householdId))).map((row) => row.objectPath);
        const [state] = await tx
          .select({ data: householdStateTable.data })
          .from(householdStateTable)
          .where(eq(householdStateTable.householdId, householdId))
          .limit(1);
        publicPhotos = [...new Set(JSON.stringify(state?.data ?? {}).match(PUBLIC_PHOTO_PATH) ?? [])];
        await tx.delete(householdsTable).where(eq(householdsTable.id, householdId));
      }

      if (invite) {
        await tx.insert(householdMembersTable).values({ householdId: invite.householdId, userId, role: "member" });
        await tx.update(householdInvitesTable)
          .set({ consumedAt: new Date(), consumedBy: userId })
          .where(eq(householdInvitesTable.id, invite.id));
      }
      return { householdDeleted: !nextMember, joinedId: invite?.householdId ?? null, receipts, publicPhotos };
    });

    if ("status" in result) {
      res.status(result.status).json({ error: result.error });
      return;
    }
    const cleanup = await Promise.allSettled([
      removeStoredFiles(RECEIPT_PHOTO_BUCKET, result.receipts),
      removeStoredFiles(PUBLIC_PHOTO_BUCKET, result.publicPhotos),
    ]);
    for (const outcome of cleanup) {
      if (outcome.status === "rejected") req.log.warn({ err: outcome.reason, userId }, "Household file cleanup incomplete");
    }
    const household = result.joinedId ? await householdSummary(result.joinedId, userId) : null;
    res.json(LeaveHouseholdResponse.parse({ householdDeleted: result.householdDeleted, household }));
  } catch (error) {
    req.log.error({ err: error, userId }, "Leaving household failed");
    res.status(500).json({ error: "We couldn't leave the household just now. Nothing changed; please try again." });
  }
});
