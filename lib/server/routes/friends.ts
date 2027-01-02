import "server-only";
import { route, type ApiRequest } from "@/lib/server/http";
import { createHash, randomBytes } from "node:crypto";
import { and, eq, or, sql, inArray, isNull, lt } from "drizzle-orm";
import {
  AcceptFriendInviteBody,
  AcceptFriendInviteResponse,
  AcceptFriendRequestParams,
  AcceptFriendRequestResponse,
  BlockFriendBody,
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
  RemoveFriendParams,
  SearchFriendByUsernameQueryParams,
  SearchFriendByUsernameResponse,
  SendFriendRequestBody,
  SendFriendRequestResponse,
  UnblockFriendParams,
  UpdateFriendProfileBody,
  UpdateFriendProfileResponse,
} from "@/lib/api/zod";
import {
  db,
  friendChallengeParticipantsTable,
  friendBlocksTable,
  friendChallengesTable,
  friendConnectionsTable,
  friendInvitesTable,
  usersTable,
} from "@/lib/server/db";
import { acceptedFriendIds, canAccessUserContent, isBlockedBetween, requireUserId } from "@/lib/server/friend-access";
import { displayNameFor, normalizeUsername } from "@/lib/server/friend-policy";
import { friendRequestEmail, sendEmail } from "@/lib/server/email";
import { siteOrigin } from "@/lib/server/site-origin";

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

/** One friend-request email per person per 12 hours, so sending and cancelling can't flood an inbox. */
const FRIEND_REQUEST_EMAIL_GAP_MS = 12 * 60 * 60 * 1000;

function profileFor(user: typeof usersTable.$inferSelect) {
  return {
    username: user.username,
    displayName: displayNameFor(user),
    profileImageUrl: user.profileImageUrl,
    chosenDisplayName: user.displayName?.trim() || null,
    friendRequestsInApp: user.friendRequestsInApp,
    friendRequestsEmail: user.friendRequestsEmail,
  };
}

export const getFriendProfile = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!user) {
    res.status(404).json({ error: "Your account profile could not be found." });
    return;
  }
  res.json(GetFriendProfileResponse.parse(profileFor(user)));
});

export const updateFriendProfile = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const parsed = UpdateFriendProfileBody.safeParse(req.body);
  if (!parsed.success) {
    const usernameIssue = parsed.error.issues.some((issue) => issue.path[0] === "username");
    res.status(400).json({ error: usernameIssue ? "Choose a username with 3–24 letters, numbers, or underscores." : "Keep your display name to 40 characters." });
    return;
  }
  const { username, displayName, friendRequestsInApp, friendRequestsEmail } = parsed.data;
  const changes: Partial<typeof usersTable.$inferInsert> = { updatedAt: new Date() };
  if (username !== undefined) changes.username = normalizeUsername(username);
  if (displayName !== undefined) changes.displayName = displayName.replace(/[\u0000-\u001f\u007f]+/g, " ").replace(/\s+/g, " ").trim() || null;
  if (friendRequestsInApp !== undefined) changes.friendRequestsInApp = friendRequestsInApp;
  if (friendRequestsEmail !== undefined) changes.friendRequestsEmail = friendRequestsEmail;
  try {
    const [user] = await db
      .update(usersTable)
      .set(changes)
      .where(eq(usersTable.id, userId))
      .returning();
    res.json(UpdateFriendProfileResponse.parse(profileFor(user)));
  } catch (error) {
    if (isUniqueViolation(error)) {
      res.status(409).json({ error: "That username is already taken. Try another one." });
      return;
    }
    req.log.error({ err: error }, "Friend profile update failed");
    res.status(500).json({ error: "We couldn't save your friend profile just now." });
  }
});

/** Emails the recipient about a new request if they want that, at most once per 12 hours. Never blocks the request. */
async function emailFriendRequest(req: ApiRequest, sender: typeof usersTable.$inferSelect, recipient: typeof usersTable.$inferSelect) {
  if (!recipient.friendRequestsEmail || !recipient.email) return;
  try {
    const cutoff = new Date(Date.now() - FRIEND_REQUEST_EMAIL_GAP_MS);
    // Claim the slot first, so two requests at once send one email.
    const claimed = await db
      .update(usersTable)
      .set({ friendRequestEmailedAt: new Date() })
      .where(and(eq(usersTable.id, recipient.id), or(isNull(usersTable.friendRequestEmailedAt), lt(usersTable.friendRequestEmailedAt, cutoff))))
      .returning({ id: usersTable.id });
    if (!claimed.length) return;
    const message = friendRequestEmail({ from: displayNameFor(sender), username: sender.username ?? "", url: `${siteOrigin(req)}/friends` });
    const result = await sendEmail({ to: recipient.email, ...message });
    if (result !== "sent") {
      await db.update(usersTable).set({ friendRequestEmailedAt: recipient.friendRequestEmailedAt }).where(eq(usersTable.id, recipient.id));
    }
  } catch (error) {
    req.log.error({ err: error }, "Friend request email failed");
  }
}

export const searchFriendByUsername = route(async (req, res): Promise<void> => {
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
  const visible = target && target.id !== userId && !(await isBlockedBetween(userId, target.id));
  res.json(SearchFriendByUsernameResponse.parse({
    account: visible ? userAccount(target) : null,
  }));
});

export const getFriends = route(async (req, res): Promise<void> => {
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
  const myBlocks = await db
    .select({ blockedUserId: friendBlocksTable.blockedUserId })
    .from(friendBlocksTable)
    .where(eq(friendBlocksTable.blockerUserId, userId))
    .orderBy(friendBlocksTable.createdAt);
  const otherIds = connections.map((row) =>
    row.requesterUserId === userId ? row.recipientUserId : row.requesterUserId,
  );
  const lookupIds = [...new Set([...otherIds, ...myBlocks.map((row) => row.blockedUserId)])];
  if (lookupIds.length === 0) {
    res.json(GetFriendsResponse.parse({ connections: [], blocked: [] }));
    return;
  }
  const accounts = await db.select().from(usersTable).where(inArray(usersTable.id, lookupIds));
  const accountById = new Map(accounts.map((account) => [account.id, account]));
  const result = connections.flatMap((row) => {
    const otherId = row.requesterUserId === userId ? row.recipientUserId : row.requesterUserId;
    const other = accountById.get(otherId);
    return other ? [serializeConnection(row, other, userId)] : [];
  });
  const blocked = myBlocks.flatMap((row) => {
    const account = accountById.get(row.blockedUserId);
    return account ? [userAccount(account)] : [];
  });
  res.json(GetFriendsResponse.parse({ connections: result, blocked }));
});

export const sendFriendRequest = route(async (req, res): Promise<void> => {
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
  // A block looks the same as no such account, so neither side learns about it.
  if (!target || target.id === userId || await isBlockedBetween(userId, target.id)) {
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
    const [sender] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
    if (sender) await emailFriendRequest(req, sender, target);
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

export const acceptFriendRequest = route(async (req, res): Promise<void> => {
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

function pairCondition(userA: string, userB: string) {
  return or(
    and(eq(friendConnectionsTable.requesterUserId, userA), eq(friendConnectionsTable.recipientUserId, userB)),
    and(eq(friendConnectionsTable.requesterUserId, userB), eq(friendConnectionsTable.recipientUserId, userA)),
  );
}

/** Removes a friendship, cancels a request you sent, or declines one you received. */
export const removeFriend = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const params = RemoveFriendParams.safeParse(req.params);
  if (!params.success || params.data.userId === userId) {
    res.status(404).json({ error: "That friend isn't in your circle." });
    return;
  }
  const removed = await db
    .delete(friendConnectionsTable)
    .where(pairCondition(userId, params.data.userId))
    .returning({ id: friendConnectionsTable.id });
  if (removed.length === 0) {
    res.status(404).json({ error: "That friend isn't in your circle." });
    return;
  }
  res.sendStatus(204);
});

/** Blocking also ends any friendship or request, and hides each person's comments from the other. */
export const blockFriend = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const parsed = BlockFriendBody.safeParse(req.body);
  if (!parsed.success || parsed.data.userId === userId) {
    res.status(404).json({ error: "We couldn't find that account." });
    return;
  }
  const targetId = parsed.data.userId;
  const [target] = await db.select({ id: usersTable.id }).from(usersTable).where(eq(usersTable.id, targetId)).limit(1);
  if (!target) {
    res.status(404).json({ error: "We couldn't find that account." });
    return;
  }
  await db.transaction(async (tx) => {
    await tx.delete(friendConnectionsTable).where(pairCondition(userId, targetId));
    await tx
      .insert(friendBlocksTable)
      .values({ blockerUserId: userId, blockedUserId: targetId })
      .onConflictDoNothing();
  });
  res.sendStatus(204);
});

export const unblockFriend = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const params = UnblockFriendParams.safeParse(req.params);
  if (params.success) {
    await db
      .delete(friendBlocksTable)
      .where(and(
        eq(friendBlocksTable.blockerUserId, userId),
        eq(friendBlocksTable.blockedUserId, params.data.userId),
      ));
  }
  res.sendStatus(204);
});

export const createFriendInvite = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const inviteCode = randomBytes(24).toString("base64url");
  const expiresAt = new Date(Date.now() + FRIEND_INVITE_TTL_MS);
  const codeHash = createHash("sha256").update(inviteCode).digest("hex");
  await db.insert(friendInvitesTable).values({ codeHash, createdByUserId: userId, expiresAt });
  res.status(201).json(CreateFriendInviteResponse.parse({ inviteCode, expiresAt }));
});

export const acceptFriendInvite = route(async (req, res): Promise<void> => {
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
    const [block] = await tx
      .select({ blockerUserId: friendBlocksTable.blockerUserId })
      .from(friendBlocksTable)
      .where(or(
        and(eq(friendBlocksTable.blockerUserId, userId), eq(friendBlocksTable.blockedUserId, invite.createdByUserId)),
        and(eq(friendBlocksTable.blockerUserId, invite.createdByUserId), eq(friendBlocksTable.blockedUserId, userId)),
      ))
      .limit(1);
    if (block) return { status: 404 as const, message: "That friend invite wasn't found." };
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

export const getFriendChallenges = route(async (req, res): Promise<void> => {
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

export const createFriendChallenge = route(async (req, res): Promise<void> => {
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

export const joinFriendChallenge = route(async (req, res): Promise<void> => {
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

export const logFriendChallengeProgress = route(async (req, res): Promise<void> => {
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

