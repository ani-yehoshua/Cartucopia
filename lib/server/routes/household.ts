import "server-only";
import { route, type ApiRequest, type ApiResponse } from "@/lib/server/http";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, sql } from "drizzle-orm";
import {
  CreateHouseholdBody,
  CreateHouseholdInviteResponse,
  CreateHouseholdResponse,
  GetHouseholdResponse,
  GetHouseholdStateResponse,
  JoinHouseholdBody,
  JoinHouseholdResponse,
  UpdateHouseholdStateBody,
  UpdateHouseholdStateResponse,
} from "@/lib/api/zod";
import {
  db,
  householdInvitesTable,
  householdMembersTable,
  householdsTable,
  householdStateTable,
} from "@/lib/server/db";

const INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;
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

  const inviteCode = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + INVITE_TTL_MS);
  const codeHash = createHash("sha256").update(inviteCode).digest("hex");
  try {
    await db.insert(householdInvitesTable).values({
      householdId: membership.householdId,
      codeHash,
      createdBy: userId,
      expiresAt,
    });
    res.status(201).json(CreateHouseholdInviteResponse.parse({ inviteCode, expiresAt }));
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

