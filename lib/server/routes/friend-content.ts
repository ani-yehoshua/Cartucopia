import "server-only";
import { route } from "@/lib/server/http";
import { and, desc, eq, gte, inArray, or, sql } from "drizzle-orm";
import {
  AddMealPostCommentBody,
  AddMealPostCommentParams,
  AddMealPostCommentResponse,
  CreateMealPostBody,
  CreateMealPostResponse,
  DeleteMealPostCommentParams,
  DeleteMealPostParams,
  GetFriendMealPhotoParams,
  GetFriendsFeedResponse,
  RequestMealPhotoUploadBody,
  ReportFriendContentBody,
  ReportFriendContentResponse,
  RequestMealPhotoUploadResponse,
  SaveSharedRecipeParams,
  SaveSharedRecipeResponse,
  ShareMealPostRecipeBody,
  ShareMealPostRecipeParams,
  ShareMealPostRecipeResponse,
  ShareRecipeWithFriendBody,
  ShareRecipeWithFriendResponse,
  ToggleMealPostReactionBody,
  ToggleMealPostReactionParams,
  ToggleMealPostReactionResponse,
  UpdateMealPostBody,
  UpdateMealPostParams,
  UpdateMealPostResponse,
} from "@/lib/api/zod";
import {
  contentReportsTable,
  db,
  householdMembersTable,
  householdStateTable,
  mealPhotoUploadsTable,
  mealPostCommentsTable,
  mealPostsTable,
  mealPostReactionsTable,
  recipeSharesTable,
  usersTable,
  type SharedRecipeSnapshot,
} from "@/lib/server/db";
import { createMealPhotoUpload, deleteMealPhoto, getMealPhotoInfo, signedMealPhotoUrl } from "@/lib/server/storage";
import { canAccessUserContent, acceptedFriendIds, blockedUserIds, isBlockedBetween, requireUserId } from "@/lib/server/friend-access";
import { contentReportEmail, sendEmail } from "@/lib/server/email";
import { displayNameFor } from "@/lib/server/friend-policy";

const allowedImageTypes = new Set(["image/jpeg", "image/png", "image/webp"]);
const allowedReactionEmojis = ["❤️", "😍", "👏", "🤤", "✨", "🙌"];

function mediaUrl(postId: string): string {
  return `/api/friends/posts/${encodeURIComponent(postId)}/photo`;
}

function recipeFromHouseholdState(value: unknown, recipeId: string): SharedRecipeSnapshot | null {
  if (!value || typeof value !== "object" || Array.isArray(value)) return null;
  const data = value as Record<string, unknown>;
  if (!Array.isArray(data.meals)) return null;
  const recipe = data.meals.find(
    (item): item is Record<string, unknown> =>
      !!item && typeof item === "object" && !Array.isArray(item) &&
      (item as Record<string, unknown>).id === recipeId,
  );
  if (!recipe || typeof recipe.name !== "string" || !Array.isArray(recipe.ingredients)) return null;
  return {
    id: recipeId,
    name: recipe.name.slice(0, 120),
    category: typeof recipe.category === "string" ? recipe.category.slice(0, 40) : "entree",
    description: typeof recipe.description === "string" ? recipe.description.slice(0, 500) : "",
    ingredients: recipe.ingredients.filter((item): item is string => typeof item === "string").slice(0, 80),
    prepMinutes: typeof recipe.prepMinutes === "number" && Number.isFinite(recipe.prepMinutes)
      ? Math.max(0, Math.min(600, Math.round(recipe.prepMinutes)))
      : 0,
    instructions: Array.isArray(recipe.instructions)
      ? recipe.instructions.filter((item): item is string => typeof item === "string").slice(0, 80)
      : [],
  };
}

async function ownRecipeFor(userId: string, recipeId: string): Promise<SharedRecipeSnapshot | null> {
  const [membership] = await db
    .select()
    .from(householdMembersTable)
    .where(eq(householdMembersTable.userId, userId))
    .limit(1);
  if (!membership) return null;
  const [state] = await db
    .select()
    .from(householdStateTable)
    .where(eq(householdStateTable.householdId, membership.householdId))
    .limit(1);
  return state?.initialized ? recipeFromHouseholdState(state.data, recipeId) : null;
}

async function serializePosts(
  posts: Array<typeof mealPostsTable.$inferSelect>,
  currentUserId: string,
) {
  if (posts.length === 0) return [];
  const authorIds = [...new Set(posts.map((post) => post.authorUserId))];
  const uploadIds = [...new Set(posts.map((post) => post.mediaUploadId))];
  const postIds = posts.map((post) => post.id);
  const [authors, uploads, comments, reactions, blocked] = await Promise.all([
    db.select().from(usersTable).where(inArray(usersTable.id, authorIds)),
    db.select().from(mealPhotoUploadsTable).where(inArray(mealPhotoUploadsTable.id, uploadIds)),
    db
      .select({
        id: mealPostCommentsTable.id,
        postId: mealPostCommentsTable.postId,
        authorUserId: mealPostCommentsTable.authorUserId,
        username: usersTable.username,
        firstName: usersTable.firstName,
        lastName: usersTable.lastName,
        email: usersTable.email,
        text: mealPostCommentsTable.text,
        createdAt: mealPostCommentsTable.createdAt,
      })
      .from(mealPostCommentsTable)
      .innerJoin(usersTable, eq(usersTable.id, mealPostCommentsTable.authorUserId))
      .where(inArray(mealPostCommentsTable.postId, postIds))
      .orderBy(mealPostCommentsTable.createdAt),
    db.select().from(mealPostReactionsTable).where(inArray(mealPostReactionsTable.postId, postIds)),
    blockedUserIds(currentUserId),
  ]);
  const authorById = new Map(authors.map((author) => [author.id, author]));
  const uploadById = new Map(uploads.map((upload) => [upload.id, upload]));
  return posts.flatMap((post) => {
    const author = authorById.get(post.authorUserId);
    const upload = uploadById.get(post.mediaUploadId);
    if (!author || !upload) return [];
    const postComments = comments
      .filter((comment) => comment.postId === post.id && !blocked.has(comment.authorUserId))
      .map((comment) => ({
        id: comment.id,
        authorUserId: comment.authorUserId,
        authorUsername: comment.username,
        authorDisplayName: displayNameFor(comment),
        text: comment.text,
        createdAt: comment.createdAt,
      }));
    const postReactions = allowedReactionEmojis.flatMap((emoji) => {
      const emojiReactions = reactions.filter(
        (reaction) => reaction.postId === post.id && reaction.emoji === emoji,
      );
      return emojiReactions.length > 0
        ? [{
            emoji,
            count: emojiReactions.length,
            reactedByMe: emojiReactions.some((reaction) => reaction.userId === currentUserId),
          }]
        : [];
    });
    return [{
      id: post.id,
      authorUserId: post.authorUserId,
      authorUsername: author.username,
      authorDisplayName: displayNameFor(author),
      caption: post.caption,
      recipeId: post.recipeId,
      recipeName: post.recipeName,
      recipe: post.recipe && post.recipeId ? recipeFromHouseholdState({ meals: [post.recipe] }, post.recipeId) : null,
      mediaUrl: mediaUrl(post.id),
      createdAt: post.createdAt,
      reactions: postReactions,
      comments: postComments,
    }];
  });
}

async function postVisibleToUser(postId: string, userId: string) {
  const [post] = await db
    .select()
    .from(mealPostsTable)
    .where(eq(mealPostsTable.id, postId))
    .limit(1);
  if (!post || !(await canAccessUserContent(userId, post.authorUserId))) return null;
  return post;
}

async function reactionSummary(postId: string, currentUserId: string) {
  const reactions = await db
    .select()
    .from(mealPostReactionsTable)
    .where(eq(mealPostReactionsTable.postId, postId));
  return allowedReactionEmojis.flatMap((emoji) => {
    const matching = reactions.filter((reaction) => reaction.emoji === emoji);
    return matching.length > 0
      ? [{
          emoji,
          count: matching.length,
          reactedByMe: matching.some((reaction) => reaction.userId === currentUserId),
        }]
      : [];
  });
}

export const requestMealPhotoUpload = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const parsed = RequestMealPhotoUploadBody.safeParse(req.body);
  if (!parsed.success || !allowedImageTypes.has(parsed.data?.contentType ?? "")) {
    res.status(400).json({ error: "Choose a JPG, PNG, or WebP photo smaller than 8 MB." });
    return;
  }
  try {
    const { uploadURL, objectPath } = await createMealPhotoUpload(userId);
    const [upload] = await db
      .insert(mealPhotoUploadsTable)
      .values({
        userId,
        objectPath,
        contentType: parsed.data.contentType,
        size: parsed.data.size,
      })
      .returning({ id: mealPhotoUploadsTable.id });
    res.status(201).json(RequestMealPhotoUploadResponse.parse({
      uploadId: upload.id,
      uploadURL,
    }));
  } catch (error) {
    req.log.error({ err: error }, "Private meal photo upload URL creation failed");
    res.status(500).json({ error: "We couldn't prepare that photo upload just now." });
  }
});

export const createMealPost = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const parsed = CreateMealPostBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Add a photo and a caption of up to 500 characters." });
    return;
  }
  const caption = parsed.data.caption.trim();
  if (caption.length > 500) {
    res.status(400).json({ error: "Keep the caption under 500 characters." });
    return;
  }
  const recipe = parsed.data.recipeId ? await ownRecipeFor(userId, parsed.data.recipeId) : null;
  if (parsed.data.recipeId && !recipe) {
    res.status(404).json({ error: "That recipe isn't in your household collection." });
    return;
  }
  const outcome = await db.transaction(async (tx) => {
    const [upload] = await tx
      .select()
      .from(mealPhotoUploadsTable)
      .where(
        and(
          eq(mealPhotoUploadsTable.id, parsed.data.mediaUploadId),
          eq(mealPhotoUploadsTable.userId, userId),
        ),
      )
      .for("update")
      .limit(1);
    if (!upload || upload.attachedAt) return { status: "invalid" as const };
    const metadata = await getMealPhotoInfo(upload.objectPath);
    if (!metadata) return { status: "missing" as const };
    if (
      !allowedImageTypes.has(metadata.contentType ?? "") ||
      metadata.contentType !== upload.contentType ||
      !metadata.size ||
      metadata.size > 8 * 1024 * 1024
    ) {
      return { status: "invalid-photo" as const };
    }
    const [post] = await tx
      .insert(mealPostsTable)
      .values({
        authorUserId: userId,
        mediaUploadId: upload.id,
        caption,
        recipeId: recipe?.id ?? null,
        recipeName: recipe?.name ?? null,
        recipe,
      })
      .returning();
    await tx
      .update(mealPhotoUploadsTable)
      .set({ attachedAt: new Date() })
      .where(eq(mealPhotoUploadsTable.id, upload.id));
    return { status: "created" as const, post };
  });
  if (outcome.status !== "created") {
    const message = outcome.status === "missing"
      ? "That photo hasn't finished uploading. Try again once the upload completes."
      : outcome.status === "invalid-photo"
        ? "That upload isn't a valid supported photo."
        : "That photo upload is missing or has already been used.";
    res.status(outcome.status === "missing" ? 409 : 403).json({ error: message });
    return;
  }
  const [post] = await serializePosts([outcome.post], userId);
  res.status(201).json(CreateMealPostResponse.parse(post));
});

export const updateMealPost = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const params = UpdateMealPostParams.safeParse(req.params);
  const parsed = UpdateMealPostBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Keep the caption under 500 characters." });
    return;
  }
  const [post] = await db
    .update(mealPostsTable)
    .set({ caption: parsed.data.caption.trim() })
    .where(and(
      eq(mealPostsTable.id, params.data.postId),
      eq(mealPostsTable.authorUserId, userId),
    ))
    .returning();
  if (!post) {
    res.status(404).json({ error: "That meal post isn't available." });
    return;
  }
  const [serializedPost] = await serializePosts([post], userId);
  res.json(UpdateMealPostResponse.parse(serializedPost));
});

export const deleteMealPost = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const params = DeleteMealPostParams.safeParse(req.params);
  if (!params.success) {
    res.status(404).json({ error: "That meal post isn't available." });
    return;
  }
  const result = await db.transaction(async (tx) => {
    const [post] = await tx
      .select()
      .from(mealPostsTable)
      .where(and(
        eq(mealPostsTable.id, params.data.postId),
        eq(mealPostsTable.authorUserId, userId),
      ))
      .for("update")
      .limit(1);
    if (!post) return "not-found" as const;

    const [upload] = await tx
      .select()
      .from(mealPhotoUploadsTable)
      .where(eq(mealPhotoUploadsTable.id, post.mediaUploadId))
      .for("update")
      .limit(1);
    if (upload) {
      // Removing a photo that's already gone is not an error.
      await deleteMealPhoto(upload.objectPath);
    }
    await tx.delete(mealPostsTable).where(eq(mealPostsTable.id, post.id));
    if (upload) {
      await tx.delete(mealPhotoUploadsTable).where(eq(mealPhotoUploadsTable.id, upload.id));
    }
    return "deleted" as const;
  });
  if (result === "not-found") {
    res.status(404).json({ error: "That meal post isn't available." });
    return;
  }
  res.sendStatus(204);
});

export const getFriendsFeed = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const friendIds = await acceptedFriendIds(userId);
  const visibleAuthors = [userId, ...friendIds];
  const [posts, shares] = await Promise.all([
    db
      .select()
      .from(mealPostsTable)
      .where(inArray(mealPostsTable.authorUserId, visibleAuthors))
      .orderBy(desc(mealPostsTable.createdAt))
      .limit(40),
    friendIds.length === 0
      ? Promise.resolve([])
      : db
        .select()
        .from(recipeSharesTable)
        .where(
          or(
            and(
              eq(recipeSharesTable.senderUserId, userId),
              inArray(recipeSharesTable.recipientUserId, friendIds),
            ),
            and(
              eq(recipeSharesTable.recipientUserId, userId),
              inArray(recipeSharesTable.senderUserId, friendIds),
            ),
          ),
        )
        .orderBy(desc(recipeSharesTable.createdAt))
        .limit(40),
  ]);
  const [serializedPosts, senders] = await Promise.all([
    serializePosts(posts, userId),
    shares.length === 0
      ? Promise.resolve([])
      : db
        .select()
        .from(usersTable)
        .where(inArray(usersTable.id, [...new Set(shares.map((share) => share.senderUserId))])),
  ]);
  const senderById = new Map(senders.map((sender) => [sender.id, sender]));
  const recipeShares = shares.flatMap((share) => {
    const sender = senderById.get(share.senderUserId);
    return sender ? [{
      id: share.id,
      senderUserId: sender.id,
      senderUsername: sender.username,
      senderDisplayName: displayNameFor(sender),
      recipe: share.recipe,
      createdAt: share.createdAt,
      savedAt: share.savedAt,
    }] : [];
  });
  res.json(GetFriendsFeedResponse.parse({ posts: serializedPosts, recipeShares }));
});

export const getFriendMealPhoto = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const params = GetFriendMealPhotoParams.safeParse(req.params);
  if (!params.success) {
    res.status(404).json({ error: "That meal photo isn't available." });
    return;
  }
  const post = await postVisibleToUser(params.data.postId, userId);
  if (!post) {
    res.status(404).json({ error: "That meal photo isn't available." });
    return;
  }
  const [upload] = await db
    .select()
    .from(mealPhotoUploadsTable)
    .where(eq(mealPhotoUploadsTable.id, post.mediaUploadId))
    .limit(1);
  if (!upload || !allowedImageTypes.has(upload.contentType)) {
    res.status(404).json({ error: "That meal photo isn't available." });
    return;
  }
  const metadata = await getMealPhotoInfo(upload.objectPath);
  if (
    !metadata ||
    metadata.contentType !== upload.contentType ||
    !metadata.size ||
    metadata.size > 8 * 1024 * 1024
  ) {
    res.status(404).json({ error: "That meal photo isn't available." });
    return;
  }
  // Vercel functions can't stream bodies over 4.5 MB, so hand the browser a
  // short-lived signed URL for this one photo instead of proxying it.
  const signedUrl = await signedMealPhotoUrl(upload.objectPath, 60);
  if (!signedUrl) {
    req.log.error({ postId: post.id }, "Private meal photo could not be signed");
    res.status(500).json({ error: "We couldn't load that meal photo just now." });
    return;
  }
  res.setHeader("Cache-Control", "private, no-store");
  res.redirect(signedUrl);
});

export const addMealPostComment = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const params = AddMealPostCommentParams.safeParse(req.params);
  const parsed = AddMealPostCommentBody.safeParse(req.body);
  if (!params.success || !parsed.success || !parsed.data.text.trim()) {
    res.status(400).json({ error: "Write a comment of up to 500 characters." });
    return;
  }
  const post = await postVisibleToUser(params.data.postId, userId);
  if (!post) {
    res.status(404).json({ error: "That post isn't available to your friends list." });
    return;
  }
  const [user] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!user) {
    res.status(404).json({ error: "Your account profile could not be found." });
    return;
  }
  const [comment] = await db
    .insert(mealPostCommentsTable)
    .values({ postId: post.id, authorUserId: userId, text: parsed.data.text.trim() })
    .returning();
  res.status(201).json(AddMealPostCommentResponse.parse({
    id: comment.id,
    authorUserId: userId,
    authorUsername: user.username,
    authorDisplayName: displayNameFor(user),
    text: comment.text,
    createdAt: comment.createdAt,
  }));
});

/** The comment's author can delete it, and so can the author of the post it's on. */
export const deleteMealPostComment = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const params = DeleteMealPostCommentParams.safeParse(req.params);
  if (!params.success) {
    res.status(404).json({ error: "That comment isn't available." });
    return;
  }
  const [found] = await db
    .select({ commentAuthor: mealPostCommentsTable.authorUserId, postAuthor: mealPostsTable.authorUserId })
    .from(mealPostCommentsTable)
    .innerJoin(mealPostsTable, eq(mealPostsTable.id, mealPostCommentsTable.postId))
    .where(and(
      eq(mealPostCommentsTable.id, params.data.commentId),
      eq(mealPostCommentsTable.postId, params.data.postId),
    ))
    .limit(1);
  if (!found || (found.commentAuthor !== userId && found.postAuthor !== userId)) {
    res.status(404).json({ error: "That comment isn't available." });
    return;
  }
  await db.delete(mealPostCommentsTable).where(eq(mealPostCommentsTable.id, params.data.commentId));
  res.sendStatus(204);
});

const REPORTS_PER_DAY = 20;

/** What's being reported, checked against what this person can actually see. */
async function reportTarget(
  userId: string,
  kind: "post" | "comment" | "recipe" | "account",
  targetId: string,
): Promise<{ reportedUserId: string; snapshot: string } | null> {
  const uuid = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
  if (kind === "account") {
    if (targetId === userId) return null;
    const [account] = await db.select().from(usersTable).where(eq(usersTable.id, targetId)).limit(1);
    return account ? { reportedUserId: account.id, snapshot: `Account @${account.username ?? "(no username)"} · ${displayNameFor(account)}` } : null;
  }
  if (!uuid.test(targetId)) return null;
  if (kind === "post") {
    const post = await postVisibleToUser(targetId, userId);
    if (!post || post.authorUserId === userId) return null;
    return { reportedUserId: post.authorUserId, snapshot: `Meal post${post.recipeName ? ` (${post.recipeName})` : ""}: ${post.caption || "(photo, no caption)"}` };
  }
  if (kind === "comment") {
    const [comment] = await db.select().from(mealPostCommentsTable).where(eq(mealPostCommentsTable.id, targetId)).limit(1);
    if (!comment || comment.authorUserId === userId || !(await postVisibleToUser(comment.postId, userId))) return null;
    return { reportedUserId: comment.authorUserId, snapshot: `Comment on post ${comment.postId}: ${comment.text}` };
  }
  const [share] = await db
    .select()
    .from(recipeSharesTable)
    .where(and(eq(recipeSharesTable.id, targetId), eq(recipeSharesTable.recipientUserId, userId)))
    .limit(1);
  if (!share) return null;
  return { reportedUserId: share.senderUserId, snapshot: `Shared recipe: ${share.recipe.name}. ${share.recipe.description}` };
}

export const reportFriendContent = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const parsed = ReportFriendContentBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "That report couldn't be read. Please try again." });
    return;
  }
  const { kind, targetId } = parsed.data;
  const reason = (parsed.data.reason ?? "").trim();
  const [recent] = await db
    .select({ count: sql<number>`count(*)::int` })
    .from(contentReportsTable)
    .where(and(
      eq(contentReportsTable.reporterUserId, userId),
      gte(contentReportsTable.createdAt, new Date(Date.now() - 24 * 60 * 60 * 1000)),
    ));
  if ((recent?.count ?? 0) >= REPORTS_PER_DAY) {
    res.status(429).json({ error: "You've sent a lot of reports today. We're on them; you can also block the person." });
    return;
  }
  const target = await reportTarget(userId, kind, targetId);
  if (!target) {
    res.status(404).json({ error: "That isn't available to report." });
    return;
  }
  const [report] = await db
    .insert(contentReportsTable)
    .values({
      reporterUserId: userId,
      reportedUserId: target.reportedUserId,
      kind,
      targetId,
      reason,
      snapshot: target.snapshot.slice(0, 2000),
    })
    .returning();

  // The report is saved either way; the email is how someone sees it quickly.
  const inbox = process.env.REPORTS_EMAIL || process.env.NEXT_PUBLIC_SUPPORT_EMAIL;
  if (inbox) {
    const [reporter, reported] = await Promise.all([
      db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1),
      db.select().from(usersTable).where(eq(usersTable.id, target.reportedUserId)).limit(1),
    ]);
    const outcome = await sendEmail({
      to: inbox,
      ...contentReportEmail({
        reportId: report.id,
        kind,
        reporter: reporter[0]?.username ? `@${reporter[0].username}` : userId,
        reported: reported[0]?.username ? `@${reported[0].username}` : target.reportedUserId,
        reportedUserId: target.reportedUserId,
        reason,
        snapshot: report.snapshot,
      }),
    });
    if (outcome !== "sent") req.log.warn({ reportId: report.id, outcome }, "Content report email was not sent");
  }
  res.status(201).json(ReportFriendContentResponse.parse({ id: report.id }));
});

export const toggleMealPostReaction = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const params = ToggleMealPostReactionParams.safeParse(req.params);
  const parsed = ToggleMealPostReactionBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Choose one of the available reactions." });
    return;
  }
  const post = await postVisibleToUser(params.data.postId, userId);
  if (!post) {
    res.status(404).json({ error: "That post isn't available to your friends list." });
    return;
  }
  const [existing] = await db
    .select()
    .from(mealPostReactionsTable)
    .where(
      and(
        eq(mealPostReactionsTable.postId, post.id),
        eq(mealPostReactionsTable.userId, userId),
        eq(mealPostReactionsTable.emoji, parsed.data.emoji),
      ),
    )
    .limit(1);
  if (existing) {
    await db
      .delete(mealPostReactionsTable)
      .where(
        and(
          eq(mealPostReactionsTable.postId, post.id),
          eq(mealPostReactionsTable.userId, userId),
          eq(mealPostReactionsTable.emoji, parsed.data.emoji),
        ),
      );
  } else {
    await db
      .insert(mealPostReactionsTable)
      .values({ postId: post.id, userId, emoji: parsed.data.emoji })
      .onConflictDoNothing();
  }
  res.json(ToggleMealPostReactionResponse.parse({
    reactions: await reactionSummary(post.id, userId),
  }));
});

/**
 * Passes the recipe on a visible meal post to one of the sender's accepted
 * friends, as an ordinary recipe share from the sender. Only the recipe goes,
 * never the photo, and never to someone the post's author has blocked.
 */
export const shareMealPostRecipe = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const params = ShareMealPostRecipeParams.safeParse(req.params);
  const parsed = ShareMealPostRecipeBody.safeParse(req.body);
  if (!params.success || !parsed.success) {
    res.status(400).json({ error: "Choose a friend to send it to." });
    return;
  }
  const post = await postVisibleToUser(params.data.postId, userId);
  const recipe = post?.recipe && post.recipeId ? recipeFromHouseholdState({ meals: [post.recipe] }, post.recipeId) : null;
  if (!post || !recipe) {
    res.status(404).json({ error: "That recipe isn't available to share." });
    return;
  }
  const recipientUserId = parsed.data.recipientUserId;
  if (recipientUserId === userId || !(await canAccessUserContent(userId, recipientUserId)) ||
      (recipientUserId !== post.authorUserId && await isBlockedBetween(post.authorUserId, recipientUserId))) {
    res.status(403).json({ error: "You can only share recipes with accepted friends." });
    return;
  }
  const [share] = await db
    .insert(recipeSharesTable)
    .values({ senderUserId: userId, recipientUserId, recipe })
    .returning();
  const [sender] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!sender) {
    res.status(404).json({ error: "Your account profile could not be found." });
    return;
  }
  res.status(201).json(ShareMealPostRecipeResponse.parse({
    id: share.id,
    senderUserId: sender.id,
    senderUsername: sender.username,
    senderDisplayName: displayNameFor(sender),
    recipe: share.recipe,
    createdAt: share.createdAt,
    savedAt: share.savedAt,
  }));
});

export const shareRecipeWithFriend = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const parsed = ShareRecipeWithFriendBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Choose a saved recipe and an accepted friend." });
    return;
  }
  if (!(await canAccessUserContent(userId, parsed.data.recipientUserId)) ||
      parsed.data.recipientUserId === userId) {
    res.status(403).json({ error: "You can only share recipes with accepted friends." });
    return;
  }
  const recipe = await ownRecipeFor(userId, parsed.data.recipeId);
  if (!recipe) {
    res.status(404).json({ error: "That recipe isn't in your household collection." });
    return;
  }
  const [share] = await db
    .insert(recipeSharesTable)
    .values({ senderUserId: userId, recipientUserId: parsed.data.recipientUserId, recipe })
    .returning();
  const [sender] = await db.select().from(usersTable).where(eq(usersTable.id, userId)).limit(1);
  if (!sender) {
    res.status(404).json({ error: "Your account profile could not be found." });
    return;
  }
  res.status(201).json(ShareRecipeWithFriendResponse.parse({
    id: share.id,
    senderUserId: sender.id,
    senderUsername: sender.username,
    senderDisplayName: displayNameFor(sender),
    recipe: share.recipe,
    createdAt: share.createdAt,
    savedAt: share.savedAt,
  }));
});

export const saveSharedRecipe = route(async (req, res): Promise<void> => {
  const userId = requireUserId(req, res);
  if (!userId) return;
  const params = SaveSharedRecipeParams.safeParse(req.params);
  if (!params.success) {
    res.status(404).json({ error: "That shared recipe isn't available." });
    return;
  }
  const [share] = await db
    .select()
    .from(recipeSharesTable)
    .where(
      and(
        eq(recipeSharesTable.id, params.data.shareId),
        eq(recipeSharesTable.recipientUserId, userId),
      ),
    )
    .limit(1);
  if (!share || !(await canAccessUserContent(userId, share.senderUserId))) {
    res.status(404).json({ error: "That shared recipe isn't available." });
    return;
  }
  const savedAt = share.savedAt ?? new Date();
  if (!share.savedAt) {
    await db.update(recipeSharesTable)
      .set({ savedAt })
      .where(eq(recipeSharesTable.id, share.id));
  }
  const [sender] = await db
    .select()
    .from(usersTable)
    .where(eq(usersTable.id, share.senderUserId))
    .limit(1);
  if (!sender) {
    res.status(404).json({ error: "That shared recipe isn't available." });
    return;
  }
  res.json(SaveSharedRecipeResponse.parse({
    shareId: share.id,
    recipe: share.recipe,
    sharedByUsername: sender.username ?? displayNameFor(sender),
    sharedByDisplayName: displayNameFor(sender),
  }));
});

