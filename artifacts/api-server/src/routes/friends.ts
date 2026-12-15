import { createHash, randomBytes } from "node:crypto";
import { and, eq, or, sql, inArray } from "drizzle-orm";
import {
  AcceptFriendInviteBody,
  AcceptFriendInviteResponse,
  AcceptFriendRequestParams,
  AcceptFriendRequestResponse,
  CreateFriendChallengeBody,
  CreateFriendChallengeResponse,
  CreateFriendInviteResponse,
  GetFriendChallengesResponse,
  GetFriendProfileResponse,
  GetFriendsResponse,
  JoinFriendChallengeParams,
  JoinFriendChallengeResponse,
  LogFriendChallengeProgressBody,
  LogFriendChallengeProgressParams,
  LogFriendChallengeProgressResponse,
  SearchFriendByUsernameQueryParams,
  SearchFriendByUsernameResponse,
  SendFriendRequestBody,
  SendFriendRequestResponse,
  UpdateFriendProfileBody,
  UpdateFriendProfileResponse,
} from "@workspace/api-zod";
import {
  db,
  friendChallengeParticipantsTable,
  friendChallengesTable,
  friendConnectionsTable,
  friendInvitesTable,
  usersTable,
} from "@workspace/db";
import { Router, type IRouter, type Request } from "express";
import { acceptedFriendIds, canAccessUserContent, requireUserId } from "../lib/friend-access";
import { displayNameFor, normalizeUsername } from "../lib/friend-policy";

const router: IRouter = Router();
const FRIEND_INVITE_TTL_MS = 7 * 24 * 60 * 60 * 1000;

function userAccount(user: typeof usersTable.$inferSelect) {
  return {
    userId: user.id,
    username: user.username,
    displayName: displayNameFor(user),
    profileImageUrl: user.profileImageUrl,
  };
}

function connectionStatus(
  row: typeof friendConnectionsTable.$inferSelect,
  currentUserId: string,
) {
  if (row.status === "accepted") return "accepted" as const;
  return row.requesterUserId === currentUserId
    ? "pending_outgoing" as const
    : "pending_incoming" as const;
}

function serializeConnection(
  row: typeof friendConnectionsTable.$inferSelect,
  other: typeof usersTable.$inferSelect,
  currentUserId: string,
) {
  return {
    ...userAccount(other),
    status: connectionStatus(row, currentUserId),
    requestId: row.status === "pending" ? row.id : null,
  };
}

function isUniqueViolation(error: unknown): boolean {
  return !!error && typeof error === "object" && "code" in error && error.code === "23505";
}

async function connectionBetween(userA: string, userB: string) {
  const [row] = await db
    .select()
    .from(friendConnectionsTable)
    .where(
      or(
        and(
          eq(friendConnectionsTable.requesterUserId, userA),
          eq(friendConnectionsTable.recipientUserId, userB),
        ),
        and(
          eq(friendConnectionsTable.requesterUserId, userB),
          eq(friendConnectionsTable.recipientUserId, userA),
        ),
      ),
    )
    .limit(1);
  return row;
}

async function serializeChallenge(challengeId: string) {
  const [challenge] = await db
    .select()
    .from(friendChallengesTable)
    .where(eq(friendChallengesTable.id, challengeId))
    .limit(1);
  if (!challenge) return null;

  const participants = await db
    .select({
      userId: friendChallengeParticipantsTable.userId,
      progress: friendChallengeParticipantsTable.progress,
      joinedAt: friendChallengeParticipantsTable.joinedAt,
      username: usersTable.username,
      firstName: usersTable.firstName,
      lastName: usersTable.lastName,
      email: usersTable.email,
    })
    .from(friendChallengeParticipantsTable)
    .innerJoin(usersTable, eq(usersTable.id, friendChallengeParticipantsTable.userId))
    .where(eq(friendChallengeParticipantsTable.challengeId, challenge.id))
    .orderBy(friendChallengeParticipantsTable.joinedAt);

  return {
    ...challenge,
    participants: participants.map((participant) => ({
      userId: participant.userId,
      username: participant.username,
      displayName: displayNameFor(participant),
      progress: participant.progress,
      joinedAt: participant.joinedAt,
    })),
  };
}

router.get("/friends/profile", async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!user) {
    res.status(404).json({ error: "Your account profile could not be found." });
    return;
  }
  res.json(GetFriendProfileResponse.parse({
    username: user.username,
    displayName: displayNameFor(user),
    profileImageUrl: user.profileImageUrl,
  }));
});

router.patch("/friends/profile", async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const parsed = UpdateFriendProfileBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Choose a username with 3–24 letters, numbers, or underscores." });
    return;
  }
  const username = normalizeUsername(parsed.data.username);
  try {
    const [user] = await db
      .update(usersTable)
      .set({ username, updatedAt: new Date() })
      .where(eq(usersTable.id, userId))
      .returning();
    res.json(UpdateFriendProfileResponse.parse({
      username: user.username,
      displayName: displayNameFor(user),
      profileImageUrl: user.profileImageUrl,
    }));
  } catch (error) {
    if (isUniqueViolation(error)) {
      res.status(409).json({ error: "That username is already taken. Try another one." });
      return;
    }
    req.log.error({ err: error }, "Friend profile update failed");
    res.status(500).json({ error: "We couldn't save your username just now." });
  }
});

router.get("/friends/search", async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const parsed = SearchFriendByUsernameQueryParams.safeParse(req.query);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a username with at least three characters." });
    return;
  }
  const targetUsername = normalizeUsername(parsed.data.username);
  const [target] = await db
    .select()
    .from(usersTable)
    .where(sql`lower(${usersTable.username}) = ${targetUsername}`)
    .limit(1);
  res.json(SearchFriendByUsernameResponse.parse({
    account: target && target.id !== userId ? userAccount(target) : null,
  }));
});

router.get("/friends", async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const connections = await db
    .select()
    .from(friendConnectionsTable)
    .where(
      or(
        eq(friendConnectionsTable.requesterUserId, userId),
        eq(friendConnectionsTable.recipientUserId, userId),
      ),
    )
    .orderBy(friendConnectionsTable.createdAt);
  if (connections.length === 0) {
    res.json(GetFriendsResponse.parse({ connections: [] }));
    return;
  }
  const otherIds = connections.map((row) =>
    row.requesterUserId === userId ? row.recipientUserId : row.requesterUserId,
  );
  const accounts = await db.select().from(usersTable).where(inArray(usersTable.id, otherIds));
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const result = connections.flatMap((row) => {
    const otherId = row.requesterUserId === userId ? row.recipientUserId : row.requesterUserId;
    const other = accountById.get(otherId);
    return other ? [serializeConnection(row, other, userId)] : [];
  });
  res.json(GetFriendsResponse.parse({ connections: result }));
});

router.post("/friends/requests", async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const parsed = SendFriendRequestBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a valid username." });
    return;
  }
  const username = normalizeUsername(parsed.data.username);
  const [target] = await db
    .select()
    .from(usersTable)
    .where(sql`lower(${usersTable.username}) = ${username}`)
    .limit(1);
  if (!target || target.id === userId) {
    res.status(404).json({ error: "We couldn't find that friend username." });
    return;
  }
  const existing = await connectionBetween(userId, target.id);
  if (existing?.status === "accepted") {
    res.status(409).json({ error: "You’re already friends." });
    return;
  }
  if (existing?.status === "pending") {
    if (existing.requesterUserId === userId) {
      res.status(409).json({ error: "That friend request is already waiting." });
      return;
    }
    const [accepted] = await db
      .update(friendConnectionsTable)
      .set({ status: "accepted", acceptedAt: new Date() })
      .where(eq(friendConnectionsTable.id, existing.id))
      .returning();
    res.status(201).json(SendFriendRequestResponse.parse(
      serializeConnection(accepted, target, userId),
    ));
    return;
  }
  try {
    const [created] = await db
      .insert(friendConnectionsTable)
      .values({ requesterUserId: userId, recipientUserId: target.id })
      .returning();
    res.status(201).json(SendFriendRequestResponse.parse(
      serializeConnection(created, target, userId),
    ));
  } catch (error) {
    if (isUniqueViolation(error)) {
      res.status(409).json({ error: "That friend request is already waiting." });
      return;
    }
    req.log.error({ err: error }, "Friend request creation failed");
    res.status(500).json({ error: "We couldn't send that friend request just now." });
  }
});

router.post("/friends/requests/:requestId/accept", async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const params = AcceptFriendRequestParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "That friend request is not valid." });
    return;
  }
  const [accepted] = await db
    .update(friendConnectionsTable)
    .set({ status: "accepted", acceptedAt: new Date() })
    .where(
      and(
        eq(friendConnectionsTable.id, params.data.requestId),
        eq(friendConnectionsTable.recipientUserId, userId),
        eq(friendConnectionsTable.status, "pending"),
      ),
    )
    .returning();
  if (!accepted) {
    res.status(404).json({ error: "That incoming friend request is no longer available." });
    return;
  }
  const [other] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, accepted.requesterUserId))
    .limit(1);
  if (!other) {
    res.status(404).json({ error: "That account is no longer available." });
    return;
  }
  res.json(AcceptFriendRequestResponse.parse(serializeConnection(accepted, other, userId)));
});

router.post("/friends/invites", async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const inviteCode = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + FRIEND_INVITE_TTL_MS);
  const codeHash = createHash("sha256").update(inviteCode).digest("hex");
  await db.insert(friendInvitesTable).values({ codeHash, createdByUserId: userId, expiresAt });
  res.status(201).json(CreateFriendInviteResponse.parse({ inviteCode, expiresAt }));
});

router.post("/friends/invites/accept", async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const parsed = AcceptFriendInviteBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Enter a valid friend invite." });
    return;
  }
  const codeHash = createHash("sha256").update(parsed.data.inviteCode.trim()).digest("hex");
  const outcome = await db.transaction(async (tx) => {
    const [invite] = await tx
      .select()
      .from(friendInvitesTable)
      .where(eq(friendInvitesTable.codeHash, codeHash))
      .for("update")
      .limit(1);
    if (!invite) return { status: 404 as const, message: "That friend invite wasn't found." };
    if (invite.expiresAt <= new Date() || invite.consumedAt) {
      return { status: 410 as const, message: "That friend invite has expired or was already used." };
    }
    if (invite.createdByUserId === userId) {
      return { status: 400 as const, message: "You can't accept your own invite." };
    }
    const [existing] = await tx
      .select()
      .from(friendConnectionsTable)
      .where(
        or(
          and(
            eq(friendConnectionsTable.requesterUserId, userId),
            eq(friendConnectionsTable.recipientUserId, invite.createdByUserId),
          ),
          and(
            eq(friendConnectionsTable.requesterUserId, invite.createdByUserId),
            eq(friendConnectionsTable.recipientUserId, userId),
          ),
        ),
      )
      .limit(1);
    if (existing?.status === "accepted") {
      await tx.update(friendInvitesTable)
        .set({ consumedAt: new Date(), consumedByUserId: userId })
        .where(eq(friendInvitesTable.id, invite.id));
      return { status: 200 as const, relationship: existing };
    }
    const acceptedAt = new Date();
    const [relationship] = existing
      ? await tx.update(friendConnectionsTable)
        .set({ status: "accepted", acceptedAt })
        .where(eq(friendConnectionsTable.id, existing.id))
        .returning()
      : await tx.insert(friendConnectionsTable)
        .values({
          requesterUserId: userId,
          recipientUserId: invite.createdByUserId,
          status: "accepted",
          acceptedAt,
        })
        .returning();
    await tx.update(friendInvitesTable)
      .set({ consumedAt: acceptedAt, consumedByUserId: userId })
      .where(eq(friendInvitesTable.id, invite.id));
    return { status: 200 as const, relationship };
  });
  if (outcome.status !== 200) {
    res.status(outcome.status).json({ error: outcome.message });
    return;
  }
  const otherId = outcome.relationship.requesterUserId === userId
    ? outcome.relationship.recipientUserId
    : outcome.relationship.requesterUserId;
  const [other] = await db.select().from(usersTable).where(eq(usersTable.id, otherId)).limit(1);
  if (!other) {
    res.status(404).json({ error: "That account is no longer available." });
    return;
  }
  res.json(AcceptFriendInviteResponse.parse(
    serializeConnection(outcome.relationship, other, userId),
  ));
});

router.get("/friends/challenges", async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const friendIds = await acceptedFriendIds(userId);
  const [memberships, friendCreated] = await Promise.all([
    db
    .select({ challengeId: friendChallengeParticipantsTable.challengeId })
    .from(friendChallengeParticipantsTable)
    .where(eq(friendChallengeParticipantsTable.userId, userId)),
    db
      .select({ challengeId: friendChallengesTable.id })
      .from(friendChallengesTable)
      .where(inArray(friendChallengesTable.createdByUserId, [userId, ...friendIds])),
  ]);
  const challengeIds = [...new Set([
    ...memberships.map(({ challengeId }) => challengeId),
    ...friendCreated.map(({ challengeId }) => challengeId),
  ])];
  const challenges = await Promise.all(
    challengeIds.map((challengeId) => serializeChallenge(challengeId)),
  );
  res.json(GetFriendChallengesResponse.parse({ challenges: challenges.filter(Boolean) }));
});

router.post("/friends/challenges", async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const parsed = CreateFriendChallengeBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Choose a challenge and at least one friend." });
    return;
  }
  const participants = [...new Set(parsed.data.participantUserIds)]
    .filter((participantId) => participantId !== userId);
  if (participants.length > 20) {
    res.status(400).json({ error: "A challenge can include up to 20 friends." });
    return;
  }
  const acceptedIds = new Set(await acceptedFriendIds(userId));
  if (participants.some((participantId) => !acceptedIds.has(participantId))) {
    res.status(403).json({ error: "Every participant must be an accepted friend." });
    return;
  }
  const today = new Date();
  const startsOn = today.toISOString().slice(0, 10);
  const end = new Date(today);
  end.setUTCDate(end.getUTCDate() + 6);
  const endsOn = end.toISOString().slice(0, 10);
  const type = parsed.data.type;
  const title = type === "no-waste-week" ? "No-waste week" : "Pantry clean-out";
  const created = await db.transaction(async (tx) => {
    const [challenge] = await tx
      .insert(friendChallengesTable)
      .values({ type, title, createdByUserId: userId, startsOn, endsOn })
      .returning();
    await tx.insert(friendChallengeParticipantsTable).values(
      [userId, ...participants].map((participantId) => ({
        challengeId: challenge.id,
        userId: participantId,
      })),
    );
    return challenge;
  });
  const result = await serializeChallenge(created.id);
  res.status(201).json(CreateFriendChallengeResponse.parse(result));
});

router.post("/friends/challenges/:challengeId/join", async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const params = JoinFriendChallengeParams.safeParse(req.params);
  if (!params.success) {
    res.status(400).json({ error: "That challenge link is not valid." });
    return;
  }
  const [challenge] = await db
    .select()
    .from(friendChallengesTable)
    .where(eq(friendChallengesTable.id, params.data.challengeId))
    .limit(1);
  if (!challenge) {
    res.status(404).json({ error: "That challenge is no longer available." });
    return;
  }
  const participants = await db
    .select({ userId: friendChallengeParticipantsTable.userId })
    .from(friendChallengeParticipantsTable)
    .where(eq(friendChallengeParticipantsTable.challengeId, challenge.id));
  const isParticipant = participants.some((participant) => participant.userId === userId);
  const canJoin = isParticipant || await Promise.all(
    participants.map((participant) => canAccessUserContent(userId, participant.userId)),
  ).then((checks) => checks.some(Boolean));
  if (!canJoin) {
    res.status(404).json({ error: "That challenge is no longer available." });
    return;
  }
  await db.insert(friendChallengeParticipantsTable)
    .values({ challengeId: challenge.id, userId })
    .onConflictDoNothing();
  const result = await serializeChallenge(challenge.id);
  res.json(JoinFriendChallengeResponse.parse(result));
});

router.post("/friends/challenges/:challengeId/progress", async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const params = LogFriendChallengeProgressParams.safeParse(req.params);
  const parsed = LogFriendChallengeProgressBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Choose a valid progress update." });
    return;
  }
  const [membership] = await db
    .update(friendChallengeParticipantsTable)
    .set({
      progress: sql`${friendChallengeParticipantsTable.progress} + ${parsed.data.increment}`,
      updatedAt: new Date(),
    })
    .where(
      and(
        eq(friendChallengeParticipantsTable.challengeId, params.data.challengeId),
        eq(friendChallengeParticipantsTable.userId, userId),
      ),
    )
    .returning();
  if (!membership) {
    res.status(404).json({ error: "Join the challenge before logging a win." });
    return;
  }
  const result = await serializeChallenge(params.data.challengeId);
  res.json(LogFriendChallengeProgressResponse.parse(result));
});

export default router;
