import { and, eq, sql } from "drizzle-orm";
import {
  CastWeeklyPlanningVoteBody,
  CastWeeklyPlanningVoteResponse,
  GetWeeklyPlanningQueryParams,
  GetWeeklyPlanningResponse,
  PlaceDinnerMatchBody,
  PlaceDinnerMatchParams,
  PlaceDinnerMatchResponse,
  SaveWeeklyPlanningSessionBody,
  SaveWeeklyPlanningSessionParams,
  SaveWeeklyPlanningSessionResponse,
  type WeeklyPlanningCandidate,
  type WeeklyPlanningSession as ApiWeeklyPlanningSession,
} from "@workspace/api-zod";
import {
  db,
  householdMembersTable,
  householdStateTable,
  weeklyPlanningItemsTable,
  weeklyPlanningMatchesTable,
  weeklyPlanningSessionsTable,
  weeklyPlanningVotesTable,
  type WeeklyPlanningKind,
} from "@workspace/db";
import { Router, type IRouter, type Request, type Response } from "express";
import { isUnanimousMatch } from "../lib/weekly-planning-logic";

const router: IRouter = Router();

type RouteFailure = { status: number; message: string };

function requireUserId(req: Request, res: Response): string | null {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Please sign in to plan with your household." });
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

function isValidDate(value: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(value)) return false;
  const date = new Date(`${value}T00:00:00.000Z`);
  return !Number.isNaN(date.getTime()) && date.toISOString().slice(0, 10) === value;
}

function isMonday(value: string): boolean {
  return isValidDate(value) && new Date(`${value}T00:00:00.000Z`).getUTCDay() === 1;
}

function addDays(weekStart: string, days: number): string {
  const date = new Date(`${weekStart}T00:00:00.000Z`);
  date.setUTCDate(date.getUTCDate() + days);
  return date.toISOString().slice(0, 10);
}

function normalizeName(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/\s+/g, " ");
}

async function memberCountFor(householdId: string): Promise<number> {
  const [{ count }] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(householdMembersTable)
    .where(eq(householdMembersTable.householdId, householdId));
  return count;
}

async function serializeSession(
  session: typeof weeklyPlanningSessionsTable.$inferSelect,
  userId: string,
  memberCount: number,
): Promise<ApiWeeklyPlanningSession> {
  const items = await db
    .select()
    .from(weeklyPlanningItemsTable)
    .where(eq(weeklyPlanningItemsTable.sessionId, session.id))
    .orderBy(weeklyPlanningItemsTable.addedAt);
  const [votes, matches] = await Promise.all([
    db.select().from(weeklyPlanningVotesTable).where(eq(weeklyPlanningVotesTable.sessionId, session.id)),
    db.select().from(weeklyPlanningMatchesTable).where(eq(weeklyPlanningMatchesTable.sessionId, session.id)),
  ]);
  const voteGroups = new Map<string, typeof votes>();
  for (const vote of votes) {
    voteGroups.set(vote.itemId, [...(voteGroups.get(vote.itemId) ?? []), vote]);
  }
  const matchByItem = new Map(matches.map((match) => [match.itemId, match]));
  return {
    id: session.id,
    kind: session.kind,
    weekStart: session.weekStart,
    memberCount,
    items: items.map((item) => {
      const itemVotes = voteGroups.get(item.itemId) ?? [];
      const match = matchByItem.get(item.itemId);
      return {
        candidate: item.candidate,
        yesCount: itemVotes.filter((vote) => vote.vote).length,
        noCount: itemVotes.filter((vote) => !vote.vote).length,
        myVote: itemVotes.find((vote) => vote.userId === userId)?.vote ?? null,
        matched: !!match,
        matchId: match?.id ?? null,
        plannedDate: match?.plannedDate ?? null,
      };
    }),
  };
}

function requireCandidateKind(kind: WeeklyPlanningKind, candidate: WeeklyPlanningCandidate): boolean {
  return kind === "dinners"
    ? candidate.source !== "grocery-list"
    : candidate.source === "grocery-list";
}

function stateDataOf(value: unknown): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  return value as Record<string, unknown>;
}

function mealFromCandidate(candidate: WeeklyPlanningCandidate) {
  return {
    id: candidate.id,
    name: candidate.name,
    category: candidate.category,
    description: candidate.description,
    ingredients: candidate.ingredients,
    prepMinutes: candidate.prepMinutes,
  };
}

function appendCandidateToHousehold(
  data: Record<string, unknown>,
  kind: WeeklyPlanningKind,
  candidate: WeeklyPlanningCandidate,
  weekStart: string,
): string | null {
  if (kind === "dinners") {
    const mealPlan = stateDataOf(data.mealPlan) ?? {};
    const matchingDate = Object.entries(mealPlan).find(([, meal]) => {
      if (!meal || typeof meal !== "object") return false;
      const saved = meal as Record<string, unknown>;
      return saved.id === candidate.id || normalizeName(String(saved.name ?? "")) === normalizeName(candidate.name);
    })?.[0];
    if (matchingDate) return matchingDate;

    const openDate = Array.from({ length: 7 }, (_, index) => addDays(weekStart, index))
      .find((date) => !mealPlan[date]);
    if (!openDate) return null;
    data.mealPlan = { ...mealPlan, [openDate]: mealFromCandidate(candidate) };
    return openDate;
  }

  const groceries = Array.isArray(data.groceries) ? data.groceries as Record<string, unknown>[] : [];
  const prefs = stateDataOf(data.prefs);
  const effectiveStore = candidate.store && candidate.store !== "usual"
    ? candidate.store
    : typeof prefs?.store === "string" ? prefs.store : "Other";
  const existing = groceries.find((item) =>
    normalizeName(String(item.name ?? "")) === normalizeName(candidate.name) &&
    normalizeName(String(item.category ?? "")) === normalizeName(candidate.category) &&
    normalizeName(String(item.store ?? effectiveStore)) === normalizeName(effectiveStore),
  );
  if (existing) {
    existing.selected = true;
    existing.priceEstimate = candidate.priceEstimate;
    existing.store = effectiveStore;
    return null;
  }
  data.groceries = [
    ...groceries,
    {
      id: candidate.id,
      name: candidate.name,
      category: candidate.category,
      priceEstimate: candidate.priceEstimate,
      selected: true,
      checked: false,
      store: effectiveStore,
    },
  ];
  return null;
}

async function createHouseholdMatch(
  tx: Parameters<Parameters<typeof db.transaction>[0]>[0],
  session: typeof weeklyPlanningSessionsTable.$inferSelect,
  candidate: WeeklyPlanningCandidate,
): Promise<string | null> {
  const [state] = await tx
    .select()
    .from(householdStateTable)
    .where(eq(householdStateTable.householdId, session.householdId))
    .for("update")
    .limit(1);
  const stateData = stateDataOf(state?.data);
  if (!state || !state.initialized || !stateData) {
    throw { status: 409, message: "Finish setting up your shared kitchen before matching items." } satisfies RouteFailure;
  }

  const plannedDate = appendCandidateToHousehold(stateData, session.kind, candidate, session.weekStart);
  await tx.update(householdStateTable)
    .set({
      data: stateData,
      revision: sql`${householdStateTable.revision} + 1`,
      updatedAt: new Date(),
    })
    .where(eq(householdStateTable.householdId, session.householdId));
  return plannedDate;
}

function sendRouteFailure(res: Response, error: unknown): boolean {
  if (!error || typeof error !== "object" || !("status" in error) || !("message" in error)) return false;
  const failure = error as RouteFailure;
  res.status(failure.status).json({ error: failure.message });
  return true;
}

router.get("/weekly-planning", async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const membership = await membershipFor(userId);
  if (!membership) {
    res.status(403).json({ error: "Join a household before planning together." });
    return;
  }
  const parsed = GetWeeklyPlanningQueryParams.safeParse(req.query);
  if (!parsed.success || !isMonday(parsed.data.weekStart)) {
    res.status(400).json({ error: "Choose a valid Monday to open that week's plan." });
    return;
  }

  const sessions = await db
    .select()
    .from(weeklyPlanningSessionsTable)
    .where(and(
      eq(weeklyPlanningSessionsTable.householdId, membership.householdId),
      eq(weeklyPlanningSessionsTable.weekStart, parsed.data.weekStart),
    ));
  const memberCount = await memberCountFor(membership.householdId);
  const response = await Promise.all(sessions.map((session) => serializeSession(session, userId, memberCount)));
  res.json(GetWeeklyPlanningResponse.parse({ sessions: response }));
});

router.put("/weekly-planning/:kind", async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const membership = await membershipFor(userId);
  if (!membership) {
    res.status(403).json({ error: "Join a household before planning together." });
    return;
  }
  const params = SaveWeeklyPlanningSessionParams.safeParse(req.params);
  const parsed = SaveWeeklyPlanningSessionBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "That planning session needs a valid type and item list." });
    return;
  }
  const kind = params.data.kind;
  if (!isMonday(parsed.data.weekStart) || parsed.data.items.some((item) => !requireCandidateKind(kind, item))) {
    res.status(400).json({ error: "Use a Monday and items that match this swipe session." });
    return;
  }
  if (new Set(parsed.data.items.map((item) => item.id)).size !== parsed.data.items.length) {
    res.status(400).json({ error: "Each planning card needs a unique item ID." });
    return;
  }

  try {
    const session = await db.transaction(async (tx) => {
      await tx.insert(weeklyPlanningSessionsTable).values({
        householdId: membership.householdId,
        weekStart: parsed.data.weekStart,
        kind,
      }).onConflictDoNothing();
      const [row] = await tx.select()
        .from(weeklyPlanningSessionsTable)
        .where(and(
          eq(weeklyPlanningSessionsTable.householdId, membership.householdId),
          eq(weeklyPlanningSessionsTable.weekStart, parsed.data.weekStart),
          eq(weeklyPlanningSessionsTable.kind, kind),
        ))
        .for("update")
        .limit(1);
      if (!row) throw new Error("Planning session could not be created.");
      if (parsed.data.items.length) {
        await tx.insert(weeklyPlanningItemsTable).values(parsed.data.items.map((candidate) => ({
          sessionId: row.id,
          itemId: candidate.id,
          candidate,
        }))).onConflictDoNothing();
      }
      return row;
    });
    const count = await memberCountFor(membership.householdId);
    res.json(SaveWeeklyPlanningSessionResponse.parse(await serializeSession(session, userId, count)));
  } catch (error) {
    req.log.error({ err: error }, "Weekly planning session save failed");
    res.status(500).json({ error: "We couldn't save that planning session. Please try again." });
  }
});

router.post("/weekly-planning/votes", async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const membership = await membershipFor(userId);
  if (!membership) {
    res.status(403).json({ error: "Join a household before planning together." });
    return;
  }
  const parsed = CastWeeklyPlanningVoteBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  try {
    const result = await db.transaction(async (tx) => {
      const [session] = await tx.select()
        .from(weeklyPlanningSessionsTable)
        .where(and(
          eq(weeklyPlanningSessionsTable.id, parsed.data.sessionId),
          eq(weeklyPlanningSessionsTable.householdId, membership.householdId),
        ))
        .for("update")
        .limit(1);
      if (!session) throw { status: 404, message: "That household planning session was not found." } satisfies RouteFailure;
      const [candidateRow] = await tx.select()
        .from(weeklyPlanningItemsTable)
        .where(and(
          eq(weeklyPlanningItemsTable.sessionId, session.id),
          eq(weeklyPlanningItemsTable.itemId, parsed.data.itemId),
        ))
        .limit(1);
      if (!candidateRow) throw { status: 404, message: "That item is no longer in the swipe session." } satisfies RouteFailure;
      const [existingMatch] = await tx.select()
        .from(weeklyPlanningMatchesTable)
        .where(and(
          eq(weeklyPlanningMatchesTable.sessionId, session.id),
          eq(weeklyPlanningMatchesTable.itemId, parsed.data.itemId),
        ))
        .limit(1);
      const [existingVote] = await tx.select()
        .from(weeklyPlanningVotesTable)
        .where(and(
          eq(weeklyPlanningVotesTable.sessionId, session.id),
          eq(weeklyPlanningVotesTable.itemId, parsed.data.itemId),
          eq(weeklyPlanningVotesTable.userId, userId),
        ))
        .limit(1);
      if (existingMatch && existingVote?.vote !== parsed.data.vote) {
        throw { status: 409, message: "This item already matched, so its shared choice is locked in." } satisfies RouteFailure;
      }

      if (!existingMatch) {
        await tx.insert(weeklyPlanningVotesTable).values({
          sessionId: session.id,
          itemId: parsed.data.itemId,
          userId,
          vote: parsed.data.vote,
        }).onConflictDoUpdate({
          target: [
            weeklyPlanningVotesTable.sessionId,
            weeklyPlanningVotesTable.itemId,
            weeklyPlanningVotesTable.userId,
          ],
          set: { vote: parsed.data.vote, updatedAt: new Date() },
        });
        const votes = await tx.select()
          .from(weeklyPlanningVotesTable)
          .where(and(
            eq(weeklyPlanningVotesTable.sessionId, session.id),
            eq(weeklyPlanningVotesTable.itemId, parsed.data.itemId),
          ));
        const members = await tx.select({ userId: householdMembersTable.userId })
          .from(householdMembersTable)
          .where(eq(householdMembersTable.householdId, membership.householdId));
        if (isUnanimousMatch(members.length, votes.map((vote) => vote.vote))) {
          const [match] = await tx.insert(weeklyPlanningMatchesTable).values({
            sessionId: session.id,
            itemId: parsed.data.itemId,
          }).onConflictDoNothing().returning();
          if (match) {
            const plannedDate = await createHouseholdMatch(tx, session, candidateRow.candidate);
            await tx.update(weeklyPlanningMatchesTable)
              .set({ plannedDate })
              .where(eq(weeklyPlanningMatchesTable.id, match.id));
          }
        }
      }
      return session;
    });
    const count = await memberCountFor(membership.householdId);
    res.json(CastWeeklyPlanningVoteResponse.parse(await serializeSession(result, userId, count)));
  } catch (error) {
    if (sendRouteFailure(res, error)) return;
    req.log.error({ err: error }, "Weekly planning vote failed");
    res.status(500).json({ error: "We couldn't save that swipe. Please try again." });
  }
});

router.put("/weekly-planning/matches/:matchId/place", async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const membership = await membershipFor(userId);
  if (!membership) {
    res.status(403).json({ error: "Join a household before planning together." });
    return;
  }
  const params = PlaceDinnerMatchParams.safeParse(req.params);
  const parsed = PlaceDinnerMatchBody.safeParse(req.body);
  if (!params.success || !parsed.success || !isValidDate(parsed.data.date)) {
    res.status(400).json({ error: "Choose a valid day for that matched dinner." });
    return;
  }
  try {
    const session = await db.transaction(async (tx) => {
      const [match] = await tx.select()
        .from(weeklyPlanningMatchesTable)
        .where(eq(weeklyPlanningMatchesTable.id, params.data.matchId))
        .for("update")
        .limit(1);
      if (!match) throw { status: 404, message: "That dinner match was not found." } satisfies RouteFailure;
      const [planningSession] = await tx.select()
        .from(weeklyPlanningSessionsTable)
        .where(and(
          eq(weeklyPlanningSessionsTable.id, match.sessionId),
          eq(weeklyPlanningSessionsTable.householdId, membership.householdId),
          eq(weeklyPlanningSessionsTable.kind, "dinners"),
        ))
        .for("update")
        .limit(1);
      if (!planningSession) throw { status: 404, message: "That dinner match was not found in your household." } satisfies RouteFailure;
      const dateOffset = Math.round(
        (new Date(`${parsed.data.date}T00:00:00.000Z`).getTime() -
          new Date(`${planningSession.weekStart}T00:00:00.000Z`).getTime()) / 86_400_000,
      );
      if (dateOffset < 0 || dateOffset > 6) {
        throw { status: 400, message: "Choose a day inside this week's plan." } satisfies RouteFailure;
      }
      const [item] = await tx.select()
        .from(weeklyPlanningItemsTable)
        .where(and(
          eq(weeklyPlanningItemsTable.sessionId, planningSession.id),
          eq(weeklyPlanningItemsTable.itemId, match.itemId),
        ))
        .limit(1);
      const [state] = await tx.select()
        .from(householdStateTable)
        .where(eq(householdStateTable.householdId, membership.householdId))
        .for("update")
        .limit(1);
      const data = stateDataOf(state?.data);
      if (!item || !state || !state.initialized || !data) {
        throw { status: 409, message: "The matched dinner or shared kitchen data is unavailable." } satisfies RouteFailure;
      }
      const mealPlan = stateDataOf(data.mealPlan) ?? {};
      const currentMeal = mealPlan[parsed.data.date];
      if (currentMeal && typeof currentMeal === "object") {
        const saved = currentMeal as Record<string, unknown>;
        if (saved.id !== item.candidate.id && normalizeName(String(saved.name ?? "")) !== normalizeName(item.candidate.name)) {
          throw { status: 409, message: "That day already has a dinner. Choose another open day." } satisfies RouteFailure;
        }
      }
      const duplicateDate = Object.entries(mealPlan).find(([date, meal]) =>
        date !== parsed.data.date &&
        !!meal &&
        typeof meal === "object" &&
        ((meal as Record<string, unknown>).id === item.candidate.id ||
          normalizeName(String((meal as Record<string, unknown>).name ?? "")) === normalizeName(item.candidate.name)),
      )?.[0];
      if (duplicateDate) {
        await tx.update(weeklyPlanningMatchesTable)
          .set({ plannedDate: duplicateDate })
          .where(eq(weeklyPlanningMatchesTable.id, match.id));
      } else {
        data.mealPlan = { ...mealPlan, [parsed.data.date]: mealFromCandidate(item.candidate) };
        await tx.update(householdStateTable)
          .set({
            data,
            revision: sql`${householdStateTable.revision} + 1`,
            updatedAt: new Date(),
          })
          .where(eq(householdStateTable.householdId, membership.householdId));
        await tx.update(weeklyPlanningMatchesTable)
          .set({ plannedDate: parsed.data.date })
          .where(eq(weeklyPlanningMatchesTable.id, match.id));
      }
      return planningSession;
    });
    const count = await memberCountFor(membership.householdId);
    res.json(PlaceDinnerMatchResponse.parse(await serializeSession(session, userId, count)));
  } catch (error) {
    if (sendRouteFailure(res, error)) return;
    req.log.error({ err: error }, "Dinner match placement failed");
    res.status(500).json({ error: "We couldn't place that dinner. Please try again." });
  }
});

export default router;
