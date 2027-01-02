'use client';

import { friendlyApiError } from '@/lib/api-error';
import { Link } from '@/lib/router';
import { PrivatePhoto } from "@/components/private-photo";
import { webOrigin } from "@/lib/platform";
import { useMemo, useRef, useState } from "react";
import { useQueryClient } from "@tanstack/react-query";
import {
  getGetFriendChallengesQueryKey,
  getGetFriendsFeedQueryKey,
  getGetFriendsQueryKey,
  getGetFriendProfileQueryKey,
  getSearchFriendByUsernameQueryKey,
  useAcceptFriendInvite,
  useAcceptFriendRequest,
  useAddMealPostComment,
  useBlockFriend,
  useCreateFriendChallenge,
  useCreateFriendInvite,
  useCreateMealPost,
  useDeleteMealPost,
  useDeleteMealPostComment,
  useGetFriendChallenges,
  useGetFriends,
  useGetFriendsFeed,
  useGetFriendProfile,
  useJoinFriendChallenge,
  useLogFriendChallengeProgress,
  useRemoveFriend,
  useReportFriendContent,
  useRequestMealPhotoUpload,
  useSaveSharedRecipe,
  useSearchFriendByUsername,
  useSendFriendRequest,
  useShareMealPostRecipe,
  useShareRecipeWithFriend,
  useToggleMealPostReaction,
  useUnblockFriend,
  useUpdateMealPost,
  useUpdateFriendProfile,
} from "@/lib/api/client";
import type { ContentReportInputKind, MealPostReactionInputEmoji } from "@/lib/api/client";
import {
  ArrowUpRight,
  Bookmark,
  Send,
  Check,
  CheckCircle2,
  ChefHat,
  Clock3,
  Ban,
  Copy,
  Ellipsis,
  Flag,
  Heart,
  ImagePlus,
  LoaderCircle,
  MessageCircle,
  Pencil,
  Plus,
  Search,
  ShieldCheck,
  Sparkles,
  Trash2,
  UserMinus,
  UsersRound,
  Utensils,
  X,
} from "lucide-react";

type Meal = {
  id: string;
  name: string;
  category: string;
  description: string;
  ingredients: string[];
  prepMinutes: number;
  instructions?: string[];
};

type FriendsPageProps = {
  meals: Meal[];
  onSaveRecipe: (recipe: Meal & { sharedBy?: { username: string; displayName: string } }) => void;
  inviteCode?: string | null;
  currentUserId: string;
};

/** Posts have one reaction, a like (stored as the ❤️ reaction; older emoji reactions still count for nothing here). */
const LIKE = "❤️" as MealPostReactionInputEmoji;
/** Something a person can report or block from: a friend, a post, a comment or a shared recipe. */
type SafetyTarget = {
  kind: ContentReportInputKind;
  targetId: string;
  userId: string;
  name: string;
  username: string | null;
  isFriend?: boolean;
};

const cx = (...classes: Array<string | false | undefined>) => classes.filter(Boolean).join(" ");
const dateLabel = (date: string) =>
  new Date(date).toLocaleDateString(undefined, { month: "short", day: "numeric" });
const friendlyError = (error: unknown) =>
  friendlyApiError(error, "That didn’t go through. Please try again.");

function Button({
  children,
  onClick,
  disabled,
  kind = "primary",
  testId,
  type = "button",
}: {
  children: React.ReactNode;
  onClick?: () => void;
  disabled?: boolean;
  kind?: "primary" | "quiet" | "outline";
  testId: string;
  type?: "button" | "submit";
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={disabled}
      data-testid={testId}
      className={cx(
        "inline-flex min-h-10 shrink-0 items-center justify-center gap-2 whitespace-nowrap rounded-full px-4 text-sm font-semibold transition duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 disabled:cursor-not-allowed disabled:opacity-50",
        kind === "primary" && "bg-primary text-primary-foreground hover:bg-primary/90",
        kind === "outline" && "border border-border bg-card text-foreground hover:bg-muted",
        kind === "quiet" && "text-muted-foreground hover:bg-muted",
      )}
    >
      {children}
    </button>
  );
}

function SectionHeading({ eyebrow, title, note }: { eyebrow: string; title: string; note?: string }) {
  return (
    <div className="mb-5">
      <p className="text-[10px] font-bold uppercase tracking-[.19em] text-primary">{eyebrow}</p>
      <h2 className="mt-1 font-serif text-[25px] leading-tight text-foreground">{title}</h2>
      {note && <p className="mt-1 max-w-xl text-sm leading-6 text-muted-foreground">{note}</p>}
    </div>
  );
}

type NoticeAt = "circle" | "post" | "feed" | "share" | "challenge" | `post-${string}`;

function Notice({ children, error = false }: { children: string; error?: boolean }) {
  return (
    <p
      role={error ? "alert" : "status"}
      data-testid={error ? "status-friends-error" : "status-friends-feedback"}
      className={cx(
        "mt-3 rounded-xl px-3.5 py-2.5 text-sm",
        error ? "bg-error-soft text-destructive" : "bg-success-soft text-success",
      )}
    >
      {children}
    </p>
  );
}

export default function FriendsPage({ meals, onSaveRecipe, inviteCode, currentUserId }: FriendsPageProps) {
  const queryClient = useQueryClient();
  const profileQuery = useGetFriendProfile();
  const friendsQuery = useGetFriends();
  const feedQuery = useGetFriendsFeed();
  const challengesQuery = useGetFriendChallenges();
  const [username, setUsername] = useState("");
  const [searchText, setSearchText] = useState("");
  const searchTerm = searchText.trim().replace(/^@/, "");
  const searchQuery = useSearchFriendByUsername(
    { username: searchTerm },
    { query: { enabled: searchTerm.length >= 3, queryKey: getSearchFriendByUsernameQueryKey({ username: searchTerm }) } },
  );
  const updateProfile = useUpdateFriendProfile();
  const sendRequest = useSendFriendRequest();
  const acceptRequest = useAcceptFriendRequest();
  const createInvite = useCreateFriendInvite();
  const acceptInvite = useAcceptFriendInvite();
  const requestUpload = useRequestMealPhotoUpload();
  const createPost = useCreateMealPost();
  const updatePost = useUpdateMealPost();
  const deletePost = useDeleteMealPost();
  const addComment = useAddMealPostComment();
  const toggleReaction = useToggleMealPostReaction();
  const shareRecipe = useShareRecipeWithFriend();
  const sharePostRecipe = useShareMealPostRecipe();
  const [sharingPostId, setSharingPostId] = useState("");
  const [sharePostTo, setSharePostTo] = useState("");
  const saveShared = useSaveSharedRecipe();
  const createChallenge = useCreateFriendChallenge();
  const joinChallenge = useJoinFriendChallenge();
  const logProgress = useLogFriendChallengeProgress();
  const removeFriend = useRemoveFriend();
  const blockFriend = useBlockFriend();
  const unblockFriend = useUnblockFriend();
  const reportContent = useReportFriendContent();
  const deleteComment = useDeleteMealPostComment();
  const [safety, setSafety] = useState<SafetyTarget | null>(null);
  const [reportReason, setReportReason] = useState("");

  // Each card shows its own result, right under the button that was pressed.
  const [notice, setNotice] = useState<{ at: NoticeAt; text: string; error: boolean } | null>(null);
  const noticeAt = useRef<NoticeAt>("circle");
  const setFeedback = (text: string) => setNotice(text ? { at: noticeAt.current, text, error: false } : null);
  const setErrorMessage = (text: string) => setNotice(text ? { at: noticeAt.current, text, error: true } : null);
  const noticeFor = (at: NoticeAt) => notice?.at === at ? <div className="mt-3"><Notice error={notice.error}>{notice.text}</Notice></div> : null;
  const [inviteCodeInput, setInviteCodeInput] = useState(inviteCode ?? "");
  const [inviteLink, setInviteLink] = useState("");
  const [copied, setCopied] = useState(false);
  const [postCaption, setPostCaption] = useState("");
  const [selectedMealId, setSelectedMealId] = useState("");
  const [photo, setPhoto] = useState<File | null>(null);
  const [photoPreview, setPhotoPreview] = useState("");
  const [commentDrafts, setCommentDrafts] = useState<Record<string, string>>({});
  const [editingPostId, setEditingPostId] = useState("");
  const [editingCaption, setEditingCaption] = useState("");
  const [recipeId, setRecipeId] = useState("");
  const [recipientId, setRecipientId] = useState("");
  const [challengeType, setChallengeType] = useState<"no-waste-week" | "pantry-clean-out">("no-waste-week");
  const [challengeFriends, setChallengeFriends] = useState<string[]>([]);
  const photoInput = useRef<HTMLInputElement>(null);

  const friends = friendsQuery.data?.connections ?? [];
  const acceptedFriends = useMemo(() => friends.filter((friend) => friend.status === "accepted"), [friends]);
  const incoming = friends.filter((friend) => friend.status === "pending_incoming");
  const outgoing = friends.filter((friend) => friend.status === "pending_outgoing");
  const posts = feedQuery.data?.posts ?? [];
  const recipeShares = feedQuery.data?.recipeShares ?? [];
  const challenges = challengesQuery.data?.challenges ?? [];
  const profile = profileQuery.data;
  const blockedAccounts = friendsQuery.data?.blocked ?? [];

  const refreshFriends = () => {
    void queryClient.invalidateQueries({ queryKey: getGetFriendsQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getGetFriendsFeedQueryKey() });
    void queryClient.invalidateQueries({ queryKey: getGetFriendChallengesQueryKey() });
  };
  const refreshFeed = () => void queryClient.invalidateQueries({ queryKey: getGetFriendsFeedQueryKey() });
  const savePostCaption = (postId: string) => runAction(() => updatePost.mutate(
    { postId, data: { caption: editingCaption.trim() } },
    {
      onSuccess: () => {
        setEditingPostId("");
        setEditingCaption("");
        setFeedback("Your meal caption was updated.");
        refreshFeed();
      },
      onError: (error) => setErrorMessage(friendlyError(error)),
    },
  ), "feed");
  const removeMealPost = (postId: string) => {
    if (!window.confirm("Delete this meal post and its photo? Comments and reactions will also be removed.")) return;
    runAction(() => deletePost.mutate({ postId }, {
      onSuccess: () => {
        if (editingPostId === postId) {
          setEditingPostId("");
          setEditingCaption("");
        }
        setFeedback("Your meal post and photo were deleted.");
        refreshFeed();
      },
      onError: (error) => setErrorMessage(friendlyError(error)),
    }), "feed");
  };
  const openSafety = (target: SafetyTarget) => {
    setReportReason("");
    setSafety((current) => current?.kind === target.kind && current.targetId === target.targetId ? null : target);
  };
  const handle = (target: SafetyTarget) => target.username ? `@${target.username}` : target.name;
  const sendReport = (target: SafetyTarget) => runAction(() => reportContent.mutate(
    { data: { kind: target.kind, targetId: target.targetId, reason: reportReason.trim() } },
    {
      onSuccess: () => {
        setSafety(null);
        setReportReason("");
        setFeedback(`Thanks for telling us. We’ll look into it. You can also block ${handle(target)} so you don’t see them.`);
      },
      onError: (error) => setErrorMessage(friendlyError(error)),
    },
  ), target.kind === "account" ? "circle" : "feed");
  const block = (target: SafetyTarget) => {
    if (!window.confirm(`Block ${handle(target)}? You’ll stop being friends, and neither of you will see the other’s posts, comments or recipes, or be able to find each other.`)) return;
    runAction(() => blockFriend.mutate({ data: { userId: target.userId } }, {
      onSuccess: () => { setSafety(null); setFeedback(`${handle(target)} is blocked.`); refreshFriends(); },
      onError: (error) => setErrorMessage(friendlyError(error)),
    }), target.kind === "account" ? "circle" : "feed");
  };
  const unfriend = (userId: string, message: string, confirmText?: string) => {
    if (confirmText && !window.confirm(confirmText)) return;
    runAction(() => removeFriend.mutate({ userId }, {
      onSuccess: () => { setSafety(null); setFeedback(message); refreshFriends(); },
      onError: (error) => setErrorMessage(friendlyError(error)),
    }));
  };
  const removeComment = (postId: string, commentId: string) => {
    if (!window.confirm("Delete this comment?")) return;
    runAction(() => deleteComment.mutate({ postId, commentId }, {
      onSuccess: () => { setFeedback("The comment was deleted."); refreshFeed(); },
      onError: (error) => setErrorMessage(friendlyError(error)),
    }), "feed");
  };
  const safetyPanel = (target: SafetyTarget) => {
    if (safety?.kind !== target.kind || safety.targetId !== target.targetId) return null;
    const what = target.kind === "account" ? handle(target) : target.kind === "recipe" ? "this recipe" : `this ${target.kind}`;
    const testKey = `${target.kind}-${target.targetId}`;
    return (
      <div className="mt-2 rounded-2xl border border-border bg-muted p-3.5" data-testid={`panel-safety-${testKey}`}>
        <div className="flex items-start justify-between gap-2">
          <p className="text-sm font-semibold">Something not right with {what}?</p>
          <button type="button" aria-label="Close" onClick={() => setSafety(null)} className="grid h-8 w-8 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-card" data-testid={`button-close-safety-${testKey}`}><X size={15} /></button>
        </div>
        <label className="sr-only" htmlFor={`report-reason-${testKey}`}>What’s wrong?</label>
        <textarea id={`report-reason-${testKey}`} value={reportReason} onChange={(event) => setReportReason(event.target.value)} maxLength={500} rows={2} placeholder="What’s wrong? (optional)" className="mt-2 w-full resize-y rounded-xl border border-border bg-background px-3 py-2 text-sm outline-none focus:border-primary" data-testid={`input-report-reason-${testKey}`} />
        <div className="mt-2 flex flex-wrap gap-2">
          <Button kind="outline" testId={`button-report-${testKey}`} disabled={reportContent.isPending} onClick={() => sendReport(target)}>{reportContent.isPending ? <LoaderCircle className="animate-spin" size={14} /> : <Flag size={14} />}Report {target.kind === "account" ? "" : what}</Button>
          {target.isFriend && <Button kind="outline" testId={`button-remove-friend-${target.userId}`} disabled={removeFriend.isPending} onClick={() => unfriend(target.userId, `${handle(target)} is no longer in your circle.`, `Remove ${handle(target)} from your friends? You’ll stop seeing each other’s meals and recipes.`)}><UserMinus size={14} />Remove friend</Button>}
          <Button kind="quiet" testId={`button-block-${testKey}`} disabled={blockFriend.isPending} onClick={() => block(target)}><Ban size={14} />Block {handle(target)}</Button>
        </div>
      </div>
    );
  };
  const refreshChallenges = () => void queryClient.invalidateQueries({ queryKey: getGetFriendChallengesQueryKey() });
  const runAction = (action: () => void, at: NoticeAt = "circle") => {
    noticeAt.current = at;
    setNotice(null);
    action();
  };
  const acceptCode = () => runAction(() => acceptInvite.mutate(
    { data: { inviteCode: inviteCodeInput.trim() } },
    { onSuccess: () => { setFeedback("You’re connected. This stays just between friends."); setInviteCodeInput(""); refreshFriends(); },
      onError: (error) => setErrorMessage(friendlyError(error)) },
  ));

  const selectPhoto = (file?: File) => {
    if (!file) return;
    noticeAt.current = "post";
    if (!["image/jpeg", "image/png", "image/webp"].includes(file.type)) {
      setErrorMessage("Choose a JPG, PNG, or WebP photo.");
      return;
    }
    if (file.size > 8_388_608) {
      setErrorMessage("That photo is over 8 MB. Choose a smaller image.");
      return;
    }
    setPhoto(file);
    setPhotoPreview(URL.createObjectURL(file));
    setErrorMessage("");
  };

  const publishPost = async () => {
    noticeAt.current = "post";
    if (!photo) { setErrorMessage("Add a meal photo before sharing."); return; }
    setNotice(null);
    try {
      const upload = await requestUpload.mutateAsync({
        data: { name: photo.name, size: photo.size, contentType: photo.type as "image/jpeg" | "image/png" | "image/webp" },
      });
      const result = await fetch(upload.uploadURL, {
        method: "PUT",
        headers: { "Content-Type": photo.type },
        body: photo,
      });
      if (!result.ok) throw new Error("The photo upload didn’t finish. Please try again.");
      await createPost.mutateAsync({
        data: { caption: postCaption.trim(), mediaUploadId: upload.uploadId, recipeId: selectedMealId || null },
      });
      setFeedback("Your meal is in the friends-only feed.");
      setPostCaption("");
      setPhoto(null);
      setPhotoPreview("");
      setSelectedMealId("");
      if (photoInput.current) photoInput.current.value = "";
      refreshFeed();
    } catch (error) {
      setErrorMessage(friendlyError(error));
    }
  };

  const handleProfileSubmit = (event: React.FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    runAction(() => updateProfile.mutate(
      { data: { username: username.trim().replace(/^@/, "") } },
      { onSuccess: () => { setFeedback("Your username is ready to share."); setUsername(""); void queryClient.invalidateQueries({ queryKey: getGetFriendProfileQueryKey() }); },
        onError: (error) => setErrorMessage(friendlyError(error)) },
    ));
  };

  const challengeCopy = (type: string) =>
    type === "no-waste-week" ? "Use what’s already in the fridge this week." : "Make something from the pantry shelf.";
  const challengesLoading = challengesQuery.isLoading;

  return (
    <div className="mx-auto max-w-[1120px] pb-10 text-foreground">
      <section className="relative mb-7 overflow-hidden rounded-[28px] border border-border bg-sunset-sun-soft px-6 py-7 sm:px-9 sm:py-9">
        <div className="pointer-events-none absolute -right-10 -top-12 h-56 w-56 rounded-full border-[30px] border-secondary/60" />
        <div className="relative max-w-[650px]">
          <h1 className="font-serif text-[clamp(34px,6vw,54px)] leading-[1.02] tracking-[-.035em] text-foreground">Good meals are<br className="hidden sm:block" /> better shared.</h1>
          <p className="mt-3 max-w-md text-sm leading-6 text-muted-foreground">A private table for the people you choose. Swap dinner ideas, celebrate what worked, and keep it personal.</p>
          <div className="mt-5 flex flex-wrap gap-2 text-[11px] font-medium text-muted-foreground">
            <span className="rounded-full border border-border bg-card/75 px-3 py-1.5"><UsersRound className="mr-1.5 inline" size={13} />Friends only</span>
            <span className="rounded-full border border-border bg-card/75 px-3 py-1.5"><Utensils className="mr-1.5 inline" size={13} />No public profiles</span>
          </div>
        </div>
      </section>


      <div className="grid gap-6 lg:grid-cols-[minmax(0,1.55fr)_minmax(280px,.8fr)]">
        <div className="space-y-6">
          <section className="rounded-[24px] border border-border bg-card p-5 shadow-sm sm:p-6">
            <SectionHeading eyebrow="First, find your people" title="Your friend circle" note="Search by username or send a private invite link." />
            {profileQuery.isLoading ? <div className="h-14 animate-pulse rounded-xl bg-muted" /> : profileQuery.isError ? (
              <div className="rounded-xl bg-error-soft p-3 text-sm text-destructive"><p>We couldn’t load your profile.</p><button className="mt-2 underline" onClick={() => profileQuery.refetch()} data-testid="button-retry-profile">Try again</button></div>
            ) : !profile?.username ? (
              <form onSubmit={handleProfileSubmit} className="rounded-2xl bg-muted p-4">
                <label htmlFor="friend-username" className="text-sm font-semibold">Choose your username</label>
                <p className="mb-3 mt-1 text-xs leading-5 text-muted-foreground">Friends can use it to find you. Use 3–24 letters, numbers, or underscores.</p>
                <p className="mb-3 text-xs leading-5 text-muted-foreground" data-testid="text-friends-rules">By setting a username, you agree to the <a href={`${webOrigin()}/support#friends-rules`} target="_blank" rel="noreferrer" className="font-semibold text-foreground underline">Friends rules</a>: keep it kind, with no harassment, hate or explicit content.</p>
                <div className="flex flex-col gap-2 sm:flex-row">
                  <div className="relative flex-1"><span className="absolute left-3 top-2.5 text-sm text-muted-foreground">@</span><input id="friend-username" className="w-full rounded-xl border border-border bg-background py-2.5 pl-8 pr-3 text-sm outline-none focus:border-primary" value={username} onChange={(event) => setUsername(event.target.value)} minLength={3} maxLength={24} pattern="[a-zA-Z0-9_]+" required data-testid="input-friend-username" /></div>
                  <Button type="submit" testId="button-save-username" disabled={updateProfile.isPending}>{updateProfile.isPending ? <LoaderCircle className="animate-spin" size={15} /> : <Check size={15} />}Set username</Button>
                </div>
              </form>
            ) : (
<div className="mb-4 rounded-2xl bg-muted px-4 py-3" data-testid="text-friend-profile">
                <div className="flex items-center justify-between gap-3">
                  <div className="min-w-0"><p className="text-[10px] font-bold uppercase tracking-[.14em] text-primary">You’re here as</p><p className="mt-0.5 font-semibold [overflow-wrap:anywhere]">{profile.displayName} <span className="font-normal text-muted-foreground">@{profile.username}</span></p></div>
                  <span className="grid h-10 w-10 shrink-0 place-items-center rounded-full bg-secondary text-sm font-bold text-foreground">{profile.displayName.slice(0, 1).toUpperCase()}</span>
                </div>
                <Link href="/account" className="mt-2 inline-block text-xs font-semibold text-primary underline" data-testid="link-edit-display-name">{profile.chosenDisplayName ? "Change display name" : "Add a display name"}</Link>
              </div>
            )}

            <div className="grid gap-3 sm:grid-cols-[1fr_auto]">
              <div className="relative">
                <Search className="absolute left-3.5 top-3 text-muted-foreground" size={16} />
                <input value={searchText} onChange={(event) => setSearchText(event.target.value)} placeholder="Find a friend by username" aria-label="Search friend by username" className="w-full rounded-full border border-border bg-background py-2.5 pl-10 pr-4 text-sm outline-none focus:border-primary" data-testid="input-search-friend" />
              </div>
              <Button kind="outline" testId="button-create-friend-invite" disabled={createInvite.isPending || !profile?.username} onClick={() => runAction(() => createInvite.mutate(undefined, {
                onSuccess: (invite) => { setInviteLink(`${webOrigin()}/friends?inviteCode=${encodeURIComponent(invite.inviteCode)}`); setFeedback("A private invite link is ready to copy."); },
                onError: (error) => setErrorMessage(friendlyError(error)),
              }))}>{createInvite.isPending ? <LoaderCircle className="animate-spin" size={15} /> : <Plus size={15} />}Create invite</Button>
            </div>
            {searchTerm.length >= 3 && (searchQuery.isLoading ? <p className="mt-3 text-sm text-muted-foreground">Looking for that username…</p> : searchQuery.isError ? <p className="mt-3 text-sm text-destructive" role="alert">Search failed. Edit the username and try again.</p> : searchQuery.data?.account ? (
              <div className="mt-3 flex items-center justify-between rounded-2xl border border-border px-4 py-3" data-testid="result-friend-search">
                <div><p className="font-semibold">{searchQuery.data.account.displayName}</p><p className="text-xs text-muted-foreground">@{searchQuery.data.account.username}</p></div>
                <Button testId="button-send-friend-request" disabled={sendRequest.isPending || friends.some((f) => f.userId === searchQuery.data?.account?.userId)} onClick={() => runAction(() => sendRequest.mutate(
                  { data: { username: searchQuery.data!.account!.username ?? searchTerm } },
                  { onSuccess: () => { setFeedback("Request sent. You’ll hear when they accept."); refreshFriends(); },
                    onError: (error) => setErrorMessage(friendlyError(error)) },
                ))}>{sendRequest.isPending ? <LoaderCircle className="animate-spin" size={15} /> : <ArrowUpRight size={15} />}Send request</Button>
              </div>
            ) : <p className="mt-3 text-sm text-muted-foreground">No account found. Check the spelling and try once more.</p>)}
            {inviteLink && <div className="mt-3 rounded-2xl border border-border bg-sunset-sun-soft p-3.5">
              <label htmlFor="friend-invite-link" className="text-xs font-semibold">Your private invite link</label>
              <div className="mt-2 flex gap-2"><input id="friend-invite-link" value={inviteLink} readOnly className="min-w-0 flex-1 rounded-lg border border-border bg-background px-3 py-2 text-xs" data-testid="input-friend-invite-link" /><Button kind="outline" testId="button-copy-friend-invite" onClick={() => { void navigator.clipboard.writeText(inviteLink); setCopied(true); setFeedback("Invite link copied."); }}>{copied ? <Check size={14} /> : <Copy size={14} />}{copied ? "Copied" : "Copy"}</Button></div>
            </div>}
            {noticeFor("circle")}
            {(inviteCode || inviteCodeInput) && <div className="mt-4 rounded-2xl border border-border bg-card p-4">
              <label htmlFor="invite-code" className="text-sm font-semibold">Were you invited?</label>
              <div className="mt-2 flex flex-col gap-2 sm:flex-row"><input id="invite-code" value={inviteCodeInput} onChange={(event) => setInviteCodeInput(event.target.value)} placeholder="Paste your invite code" className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2.5 text-sm" data-testid="input-accept-friend-invite" /><Button testId="button-accept-friend-invite" disabled={inviteCodeInput.trim().length < 16 || acceptInvite.isPending} onClick={acceptCode}>{acceptInvite.isPending ? <LoaderCircle className="animate-spin" size={15} /> : <CheckCircle2 size={15} />}Join their circle</Button></div>
            </div>}
            {friendsQuery.isLoading ? <div className="mt-4 h-20 animate-pulse rounded-2xl bg-muted" /> : friendsQuery.isError ? <div className="mt-4 rounded-xl bg-error-soft p-3 text-sm text-destructive"><p>Friend connections didn’t load.</p><button className="mt-2 underline" onClick={() => friendsQuery.refetch()} data-testid="button-retry-friends">Try again</button></div> : (
              <div className="mt-4 space-y-2">
                {incoming.map((friend) => <div key={friend.userId} className="flex items-center justify-between rounded-2xl bg-muted px-4 py-3" data-testid={`card-incoming-request-${friend.userId}`}><div><p className="text-sm font-semibold">{friend.displayName}</p><p className="text-xs text-muted-foreground">@{friend.username} sent a request</p></div><div className="flex items-center gap-1"><Button kind="quiet" testId={`button-decline-request-${friend.userId}`} disabled={removeFriend.isPending} onClick={() => unfriend(friend.userId, "Request declined.")}>Decline</Button><Button testId={`button-accept-request-${friend.userId}`} disabled={acceptRequest.isPending} onClick={() => runAction(() => acceptRequest.mutate({ requestId: friend.requestId ?? "" }, { onSuccess: () => { setFeedback(`You and ${friend.displayName} are connected.`); refreshFriends(); }, onError: (error) => setErrorMessage(friendlyError(error)) }))}><Check size={14} />Accept</Button><button type="button" aria-label={`More for @${friend.username}`} onClick={() => openSafety({ kind: "account", targetId: friend.userId, userId: friend.userId, name: friend.displayName, username: friend.username })} className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-card" data-testid={`button-more-request-${friend.userId}`}><Ellipsis size={16} /></button></div></div>)}
                {incoming.map((friend) => <div key={`safety-${friend.userId}`}>{safetyPanel({ kind: "account", targetId: friend.userId, userId: friend.userId, name: friend.displayName, username: friend.username })}</div>)}
                {acceptedFriends.length > 0 && <div className="flex flex-wrap gap-2 pt-1">{acceptedFriends.map((friend) => <button type="button" key={friend.userId} aria-expanded={safety?.kind === "account" && safety.targetId === friend.userId} onClick={() => openSafety({ kind: "account", targetId: friend.userId, userId: friend.userId, name: friend.displayName, username: friend.username, isFriend: true })} className="rounded-full border border-border bg-card px-3 py-1.5 text-xs text-foreground hover:bg-muted" data-testid={`friend-chip-${friend.userId}`}>{friend.displayName} <span className="text-muted-foreground">@{friend.username}</span></button>)}</div>}
                {acceptedFriends.map((friend) => <div key={`safety-${friend.userId}`}>{safetyPanel({ kind: "account", targetId: friend.userId, userId: friend.userId, name: friend.displayName, username: friend.username, isFriend: true })}</div>)}
                {outgoing.map((friend) => <p key={friend.userId} className="text-xs text-muted-foreground" data-testid={`status-outgoing-request-${friend.userId}`}>Request sent to @{friend.username} · <button type="button" className="underline hover:text-foreground disabled:opacity-50" disabled={removeFriend.isPending} onClick={() => unfriend(friend.userId, "Request cancelled.")} data-testid={`button-cancel-request-${friend.userId}`}>Cancel</button></p>)}
                {blockedAccounts.length > 0 && <div className="pt-1" data-testid="list-blocked-accounts"><p className="text-[11px] font-semibold text-muted-foreground">Blocked</p><div className="mt-1.5 flex flex-wrap gap-2">{blockedAccounts.map((account) => <span key={account.userId} className="inline-flex items-center gap-1.5 rounded-full border border-border bg-muted px-3 py-1 text-xs text-muted-foreground" data-testid={`chip-blocked-${account.userId}`}>@{account.username ?? account.displayName}<button type="button" className="font-semibold text-foreground underline disabled:opacity-50" disabled={unblockFriend.isPending} onClick={() => runAction(() => unblockFriend.mutate({ userId: account.userId }, { onSuccess: () => { setFeedback(`@${account.username ?? account.displayName} is unblocked.`); refreshFriends(); }, onError: (error) => setErrorMessage(friendlyError(error)) }))} data-testid={`button-unblock-${account.userId}`}>Unblock</button></span>)}</div></div>}
                {!friends.length && !blockedAccounts.length && <div className="rounded-2xl border border-dashed border-border px-4 py-5 text-center"><p className="font-serif text-lg">Your table has room.</p><p className="mt-1 text-xs text-muted-foreground">Search for someone you know, or send them a private invite.</p></div>}
              </div>
            )}
          </section>

          <section className="rounded-[24px] border border-border bg-card p-5 shadow-sm sm:p-6">
            <SectionHeading eyebrow="From your kitchen" title="Share a finished meal" note="Post a real photo, and link one of your saved recipes if you like." />
            <div className="grid gap-4 sm:grid-cols-[180px_minmax(0,1fr)]">
              <button type="button" onClick={() => photoInput.current?.click()} className="group relative grid min-h-[158px] place-items-center overflow-hidden rounded-2xl border border-dashed border-border bg-sunset-sun-soft text-center focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary" data-testid="button-choose-meal-photo">
                {photoPreview ? <img src={photoPreview} alt="Selected meal preview" className="absolute inset-0 h-full w-full object-cover" /> : <span className="px-4"><ImagePlus className="mx-auto mb-2 text-primary" size={24} /><span className="block text-sm font-semibold">Add a meal photo</span><span className="mt-1 block text-[11px] text-muted-foreground">JPG, PNG or WebP · up to 8 MB</span></span>}
                {photoPreview && <span className="absolute inset-x-0 bottom-0 bg-sunset-denim/75 px-3 py-2 text-xs font-semibold text-white">Change photo</span>}
              </button>
              <input ref={photoInput} type="file" accept="image/jpeg,image/png,image/webp" className="sr-only" onChange={(event) => selectPhoto(event.target.files?.[0])} data-testid="input-meal-photo" />
              <div className="space-y-3">
                <label className="block text-xs font-semibold" htmlFor="meal-recipe-select">Recipe from your collection <span className="font-normal text-muted-foreground">(optional)</span></label>
                <select id="meal-recipe-select" value={selectedMealId} onChange={(event) => setSelectedMealId(event.target.value)} className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-primary" data-testid="select-meal-recipe">
                  <option value="">No recipe</option>{meals.map((meal) => <option key={meal.id} value={meal.id}>{meal.name}</option>)}
                </select>
                <label className="block text-xs font-semibold" htmlFor="meal-caption">A little note</label>
                <textarea id="meal-caption" value={postCaption} onChange={(event) => setPostCaption(event.target.value)} maxLength={500} rows={2} placeholder="How did it turn out?" className="w-full resize-y rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-primary" data-testid="input-meal-caption" />
                <div className="flex items-center justify-between gap-3">
                  <span className="text-[11px] text-muted-foreground">Only accepted friends can see this.</span>
                  <Button testId="button-publish-meal-post" disabled={requestUpload.isPending || createPost.isPending} onClick={publishPost}>{requestUpload.isPending || createPost.isPending ? <LoaderCircle className="animate-spin" size={15} /> : <ArrowUpRight size={15} />}Share meal</Button>
                </div>
                {noticeFor("post")}
              </div>
            </div>
          </section>

          <section className="rounded-[24px] border border-border bg-card p-5 shadow-sm sm:p-6">
            <div className="flex flex-wrap items-end justify-between gap-2">
              <SectionHeading eyebrow="At your friends’ tables" title="The little feed" note="Recent meals and recipes, shared privately with your circle." />
              <span className="mb-5 inline-flex items-center gap-1.5 text-[10px] font-semibold uppercase tracking-[.13em] text-primary"><ShieldCheck size={13} />Private</span>
            </div>
            {notice?.at === "feed" && <div className="-mt-2 mb-4"><Notice error={notice.error}>{notice.text}</Notice></div>}
            {feedQuery.isLoading ? <div className="space-y-3"><div className="h-60 animate-pulse rounded-2xl bg-muted" /><div className="h-24 animate-pulse rounded-2xl bg-muted" /></div> : feedQuery.isError ? (
              <div className="rounded-2xl bg-error-soft p-4 text-sm text-destructive"><p>We couldn’t bring in the feed just now.</p><button className="mt-2 underline" onClick={() => feedQuery.refetch()} data-testid="button-retry-feed">Try again</button></div>
            ) : !posts.length && !recipeShares.length ? (
              <div className="rounded-2xl border border-dashed border-border px-5 py-9 text-center"><div className="mx-auto grid h-11 w-11 place-items-center rounded-full bg-sunset-sun-soft text-primary"><ChefHat size={20} /></div><p className="mt-3 font-serif text-xl">A quiet table, for now.</p><p className="mx-auto mt-1 max-w-sm text-sm leading-6 text-muted-foreground">When your friends share a meal or recipe, it’ll land here. You can start with a plate of your own.</p></div>
            ) : <div className="space-y-4">
              {posts.map((post) => <article key={post.id} className="overflow-hidden rounded-[20px] border border-border bg-card" data-testid={`card-meal-post-${post.id}`}>
                <div className="flex items-center gap-3 px-4 py-3.5">
                  <span className="grid h-9 w-9 shrink-0 place-items-center rounded-full bg-secondary text-sm font-bold text-foreground">{post.authorDisplayName.slice(0, 1).toUpperCase()}</span>
                  <div className="min-w-0 flex-1"><p className="truncate text-sm font-semibold">{post.authorDisplayName} <span className="font-normal text-muted-foreground">@{post.authorUsername}</span></p><p className="text-[11px] text-muted-foreground">{dateLabel(post.createdAt)}{post.recipeName ? ` · ${post.recipeName}` : ""}</p></div>
                  {post.authorUserId === currentUserId && <div className="flex items-center gap-1">
                    <button type="button" aria-label={`Edit caption for ${post.recipeName ?? "meal post"}`} onClick={() => { setEditingPostId(post.id); setEditingCaption(post.caption); }} className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-muted" data-testid={`button-edit-meal-post-${post.id}`}><Pencil size={15} /></button>
                    <button type="button" aria-label={`Delete ${post.recipeName ?? "meal post"}`} disabled={deletePost.isPending} onClick={() => removeMealPost(post.id)} className="grid h-9 w-9 place-items-center rounded-full text-destructive hover:bg-error-soft disabled:opacity-50" data-testid={`button-delete-meal-post-${post.id}`}><Trash2 size={15} /></button>
                  </div>}
                  {post.authorUserId !== currentUserId && <button type="button" aria-label={`Report or block ${post.authorDisplayName}`} onClick={() => openSafety({ kind: "post", targetId: post.id, userId: post.authorUserId, name: post.authorDisplayName, username: post.authorUsername })} className="grid h-9 w-9 place-items-center rounded-full text-muted-foreground hover:bg-muted" data-testid={`button-more-meal-post-${post.id}`}><Ellipsis size={16} /></button>}
                </div>
                {safetyPanel({ kind: "post", targetId: post.id, userId: post.authorUserId, name: post.authorDisplayName, username: post.authorUsername }) && <div className="px-4 pb-3">{safetyPanel({ kind: "post", targetId: post.id, userId: post.authorUserId, name: post.authorDisplayName, username: post.authorUsername })}</div>}
                <PrivatePhoto path={post.mediaUrl} alt={post.recipeName ? `${post.recipeName} shared meal` : "A meal shared by a friend"} className="max-h-[420px] w-full bg-muted object-cover" loading="lazy" data-testid={`img-meal-post-${post.id}`} />
                {editingPostId === post.id ? <form onSubmit={(event) => { event.preventDefault(); savePostCaption(post.id); }} className="space-y-2 px-4 pt-3">
                  <label className="sr-only" htmlFor={`edit-caption-${post.id}`}>Edit meal caption</label>
                  <textarea id={`edit-caption-${post.id}`} value={editingCaption} onChange={(event) => setEditingCaption(event.target.value)} maxLength={500} rows={2} className="w-full resize-y rounded-xl border border-border bg-background px-3 py-2.5 text-sm outline-none focus:border-primary" data-testid={`input-edit-meal-caption-${post.id}`} />
                  <div className="flex justify-end gap-2">
                    <Button kind="quiet" testId={`button-cancel-edit-meal-post-${post.id}`} onClick={() => { setEditingPostId(""); setEditingCaption(""); }}>Cancel</Button>
                    <Button type="submit" testId={`button-save-edit-meal-post-${post.id}`} disabled={updatePost.isPending}>{updatePost.isPending ? <LoaderCircle className="animate-spin" size={15} /> : <Check size={15} />}Save caption</Button>
                  </div>
                </form> : post.caption && <p className="px-4 pt-3 text-sm leading-6">{post.caption}</p>}
                {(() => {
                  const like = post.reactions.find((item) => item.emoji === LIKE);
                  const liked = like?.reactedByMe ?? false;
                  const recipe = post.recipe;
                  const mine = post.authorUserId === currentUserId;
                  const saved = Boolean(recipe && meals.some((meal) => meal.name.trim().toLowerCase() === recipe.name.trim().toLowerCase()));
                  const shareTargets = acceptedFriends.filter((friend) => friend.userId !== post.authorUserId);
                  const chip = "inline-flex min-h-9 items-center gap-1.5 rounded-full border px-3.5 transition hover:-translate-y-0.5 disabled:opacity-55";
                  return <>
                    <div className="flex flex-wrap items-center gap-2 px-4 pb-2 pt-3" data-testid={`row-post-actions-${post.id}`}>
                      <button type="button" aria-pressed={liked} aria-label={liked ? "Unlike" : "Like"} disabled={toggleReaction.isPending} onClick={() => runAction(() => toggleReaction.mutate({ postId: post.id, data: { emoji: LIKE } }, { onSuccess: refreshFeed, onError: (error) => setErrorMessage(friendlyError(error)) }), `post-${post.id}`)} className={cx(chip, liked ? "border-sunset-coral bg-sunset-coral-soft text-sunset-coral" : "border-border bg-card text-foreground")} data-testid={`button-like-${post.id}`}><Heart size={15} className={liked ? "fill-current" : ""} /><span className="text-xs font-semibold">{liked ? "Liked" : "Like"}{like?.count ? ` · ${like.count}` : ""}</span></button>
                      {recipe && !mine && <button type="button" disabled={saved} onClick={() => { noticeAt.current = `post-${post.id}`; onSaveRecipe({ ...recipe, sharedBy: { username: post.authorUsername ?? post.authorDisplayName, displayName: post.authorDisplayName } } as Parameters<typeof onSaveRecipe>[0]); setFeedback(`${recipe.name} is in your Meals.`); }} className={cx(chip, "border-border bg-card text-foreground")} data-testid={`button-save-post-recipe-${post.id}`}>{saved ? <Check size={15} /> : <Bookmark size={15} />}<span className="text-xs font-semibold">{saved ? "Saved" : "Save recipe"}</span></button>}
                      {recipe && <button type="button" aria-expanded={sharingPostId === post.id} onClick={() => { setSharingPostId((current) => current === post.id ? "" : post.id); setSharePostTo(""); }} className={cx(chip, sharingPostId === post.id ? "border-primary bg-primary/10 text-foreground" : "border-border bg-card text-foreground")} data-testid={`button-share-post-recipe-${post.id}`}><Send size={15} /><span className="text-xs font-semibold">Share</span></button>}
                    </div>
                    {recipe && sharingPostId === post.id && <div className="mx-4 mb-2 rounded-2xl bg-muted p-3" data-testid={`panel-share-post-recipe-${post.id}`}>
                      {!shareTargets.length ? <p className="text-xs text-muted-foreground">Once another friend accepts your request, you can send them {recipe.name}.</p> : <>
                        <label htmlFor={`share-post-${post.id}`} className="text-xs font-semibold">Send the {recipe.name} recipe to</label>
                        <div className="mt-2 flex flex-col gap-2 sm:flex-row">
                          <select id={`share-post-${post.id}`} value={sharePostTo} onChange={(event) => setSharePostTo(event.target.value)} className="min-w-0 flex-1 rounded-xl border border-border bg-background px-3 py-2.5 text-sm" data-testid={`select-share-post-recipe-${post.id}`}><option value="">Choose a friend</option>{shareTargets.map((friend) => <option key={friend.userId} value={friend.userId}>{friend.displayName} (@{friend.username})</option>)}</select>
                          <Button testId={`button-send-post-recipe-${post.id}`} disabled={!sharePostTo || sharePostRecipe.isPending} onClick={() => runAction(() => sharePostRecipe.mutate({ postId: post.id, data: { recipientUserId: sharePostTo } }, { onSuccess: () => { const to = shareTargets.find((friend) => friend.userId === sharePostTo); setSharingPostId(""); setSharePostTo(""); setFeedback(`${recipe.name} is on its way to ${to?.displayName ?? "your friend"}.`); }, onError: (error) => setErrorMessage(friendlyError(error)) }), `post-${post.id}`)}>{sharePostRecipe.isPending ? <LoaderCircle className="animate-spin" size={15} /> : <Send size={15} />}Send</Button>
                        </div>
                        <p className="mt-2 text-[11px] text-muted-foreground">Just the recipe goes, not the photo.</p>
                      </>}
                    </div>}
                    {notice?.at === `post-${post.id}` && <div className="mx-4 mb-2"><Notice error={notice.error}>{notice.text}</Notice></div>}
                  </>;
                })()}
                {post.comments.length > 0 && <div className="space-y-2 border-t border-border px-4 py-3">{post.comments.map((comment) => {
                  const target: SafetyTarget = { kind: "comment", targetId: comment.id, userId: comment.authorUserId, name: comment.authorDisplayName, username: comment.authorUsername };
                  const canDelete = comment.authorUserId === currentUserId || post.authorUserId === currentUserId;
                  return <div key={comment.id}>
                    <div className="group flex items-start gap-2">
                      <p className="min-w-0 flex-1 text-xs leading-5" data-testid={`text-comment-${comment.id}`}><span className="font-semibold">{comment.authorDisplayName}</span> <span className="text-muted-foreground">{comment.text}</span></p>
                      {comment.authorUserId !== currentUserId && <button type="button" aria-label={`Report or block ${comment.authorDisplayName}'s comment`} onClick={() => openSafety(target)} className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted" data-testid={`button-more-comment-${comment.id}`}><Flag size={12} /></button>}
                      {canDelete && <button type="button" aria-label="Delete comment" disabled={deleteComment.isPending} onClick={() => removeComment(post.id, comment.id)} className="grid h-6 w-6 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-error-soft hover:text-destructive disabled:opacity-50" data-testid={`button-delete-comment-${comment.id}`}><Trash2 size={12} /></button>}
                    </div>
                    {safetyPanel(target)}
                  </div>;
                })}</div>}
                <form onSubmit={(event) => { event.preventDefault(); const text = (commentDrafts[post.id] ?? "").trim(); if (!text) return; runAction(() => addComment.mutate({ postId: post.id, data: { text } }, { onSuccess: () => { setCommentDrafts((drafts) => ({ ...drafts, [post.id]: "" })); refreshFeed(); setFeedback("Your comment was added."); }, onError: (error) => setErrorMessage(friendlyError(error)) }), "feed"); }} className="flex gap-2 border-t border-border p-3.5">
                  <input value={commentDrafts[post.id] ?? ""} onChange={(event) => setCommentDrafts((drafts) => ({ ...drafts, [post.id]: event.target.value }))} maxLength={500} placeholder="Leave a kind note…" aria-label={`Comment on ${post.authorDisplayName}'s meal`} className="min-w-0 flex-1 rounded-full border border-border bg-background px-4 py-2 text-xs outline-none focus:border-primary" data-testid={`input-comment-${post.id}`} />
                  <button type="submit" aria-label="Send comment" disabled={addComment.isPending} className="grid h-9 w-9 place-items-center rounded-full bg-primary text-primary-foreground disabled:opacity-50" data-testid={`button-comment-${post.id}`}><MessageCircle size={15} /></button>
                </form>
              </article>)}
              {recipeShares.map((share) => <article key={share.id} className="rounded-[20px] border border-border bg-sunset-sun-soft p-4 sm:p-5" data-testid={`card-shared-recipe-${share.id}`}>
                <div className="flex items-start gap-3"><div className="grid h-10 w-10 shrink-0 place-items-center rounded-2xl bg-secondary text-foreground"><ChefHat size={19} /></div><div className="min-w-0 flex-1"><p className="text-xs text-muted-foreground">{share.senderDisplayName} shared a recipe</p><h3 className="mt-0.5 font-serif text-xl">{share.recipe.name}</h3><p className="mt-1 text-xs leading-5 text-muted-foreground">{share.recipe.description}</p></div>{share.senderUserId !== currentUserId && <button type="button" aria-label={`Report or block ${share.senderDisplayName}`} onClick={() => openSafety({ kind: "recipe", targetId: share.id, userId: share.senderUserId, name: share.senderDisplayName, username: share.senderUsername })} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-card" data-testid={`button-more-shared-recipe-${share.id}`}><Ellipsis size={16} /></button>}</div>
                {safetyPanel({ kind: "recipe", targetId: share.id, userId: share.senderUserId, name: share.senderDisplayName, username: share.senderUsername })}
                <div className="mt-3 flex flex-wrap gap-2 text-[11px] text-muted-foreground"><span className="rounded-full bg-card px-2.5 py-1">{share.recipe.category}</span><span className="inline-flex items-center gap-1 rounded-full bg-card px-2.5 py-1"><Clock3 size={12} />{share.recipe.prepMinutes} min</span><span className="rounded-full bg-card px-2.5 py-1">{share.recipe.ingredients.length} ingredients</span></div>
                {share.savedAt ? <p className="mt-3 text-xs font-semibold text-success" data-testid={`status-recipe-saved-${share.id}`}>Saved to your recipe box</p> : <Button kind="outline" testId={`button-save-shared-recipe-${share.id}`} disabled={saveShared.isPending} onClick={() => runAction(() => saveShared.mutate({ shareId: share.id }, { onSuccess: (saved) => {
                  onSaveRecipe({ ...saved.recipe, sharedBy: { username: saved.sharedByUsername, displayName: saved.sharedByDisplayName } });
                  setFeedback(`${saved.recipe.name} was saved to your recipes.`);
                  refreshFeed();
                }, onError: (error) => setErrorMessage(friendlyError(error)) }), "feed")}><Plus size={14} />Save recipe</Button>}
              </article>)}
            </div>}
          </section>
        </div>

        <aside className="space-y-6">
          <section className="rounded-[24px] border border-border bg-card p-5 shadow-sm sm:p-6">
            <SectionHeading eyebrow="Pass a favorite along" title="Share a recipe" note="Send one of your saved recipes directly to a friend." />
            {!acceptedFriends.length ? <div className="rounded-2xl bg-muted p-4 text-sm leading-6 text-muted-foreground">You’ll be able to share recipes once a friend accepts your request.</div> : (
              <div className="space-y-3">
                <label className="block text-xs font-semibold" htmlFor="share-friend">Send to</label>
                <select id="share-friend" value={recipientId} onChange={(event) => setRecipientId(event.target.value)} className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm" data-testid="select-recipe-recipient"><option value="">Choose a friend</option>{acceptedFriends.map((friend) => <option key={friend.userId} value={friend.userId}>{friend.displayName} (@{friend.username})</option>)}</select>
                <label className="block text-xs font-semibold" htmlFor="share-recipe">Your recipe</label>
                <select id="share-recipe" value={recipeId} onChange={(event) => setRecipeId(event.target.value)} className="w-full rounded-xl border border-border bg-background px-3 py-2.5 text-sm" data-testid="select-share-recipe"><option value="">Choose a recipe</option>{meals.map((meal) => <option key={meal.id} value={meal.id}>{meal.name}</option>)}</select>
                <Button testId="button-share-recipe" disabled={!recipientId || !recipeId || shareRecipe.isPending} onClick={() => runAction(() => shareRecipe.mutate({ data: { recipientUserId: recipientId, recipeId } }, { onSuccess: () => { setFeedback("Recipe sent privately."); setRecipientId(""); setRecipeId(""); refreshFeed(); }, onError: (error) => setErrorMessage(friendlyError(error)) }), "share")}>{shareRecipe.isPending ? <LoaderCircle className="animate-spin" size={15} /> : <ArrowUpRight size={15} />}Send recipe</Button>
                {noticeFor("share")}
              </div>
            )}
          </section>

          <section className="rounded-[24px] border border-border bg-card p-5 shadow-sm sm:p-6">
            <SectionHeading eyebrow="A little kitchen ritual" title="Friend challenges" note="Opt in together, keep good food in use, and log your small wins." />
            <div className="space-y-2">
              <label className={cx("flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition", challengeType === "no-waste-week" ? "border-primary bg-primary/10" : "border-border")}><input type="radio" name="challenge-type" checked={challengeType === "no-waste-week"} onChange={() => setChallengeType("no-waste-week")} className="mt-1 accent-sunset-coral" data-testid="radio-challenge-no-waste" /><span><span className="block text-sm font-semibold">No-waste week</span><span className="mt-0.5 block text-xs text-muted-foreground">Use what’s already in the fridge this week.</span></span></label>
              <label className={cx("flex cursor-pointer items-start gap-3 rounded-2xl border p-3.5 transition", challengeType === "pantry-clean-out" ? "border-primary bg-primary/10" : "border-border")}><input type="radio" name="challenge-type" checked={challengeType === "pantry-clean-out"} onChange={() => setChallengeType("pantry-clean-out")} className="mt-1 accent-sunset-coral" data-testid="radio-challenge-pantry" /><span><span className="block text-sm font-semibold">Pantry clean-out</span><span className="mt-0.5 block text-xs text-muted-foreground">Make something from the pantry shelf.</span></span></label>
            </div>
            {acceptedFriends.length > 0 && <div className="mt-3"><p className="mb-2 text-[11px] font-semibold text-foreground">Invite friends to join</p><div className="flex flex-wrap gap-1.5">{acceptedFriends.map((friend) => {
              const selected = challengeFriends.includes(friend.userId);
              return <button type="button" key={friend.userId} aria-pressed={selected} onClick={() => setChallengeFriends((ids) => selected ? ids.filter((id) => id !== friend.userId) : [...ids, friend.userId])} className={cx("rounded-full border px-3 py-1.5 text-xs", selected ? "border-primary bg-primary/10 text-foreground" : "border-border bg-card text-muted-foreground")} data-testid={`button-select-challenge-friend-${friend.userId}`}>{selected && <Check className="mr-1 inline" size={12} />}{friend.displayName}</button>;
            })}</div></div>}
            <div className="mt-4"><Button kind="outline" testId="button-create-friend-challenge" disabled={createChallenge.isPending || !acceptedFriends.length || !challengeFriends.length} onClick={() => runAction(() => createChallenge.mutate({ data: { type: challengeType, participantUserIds: challengeFriends } }, { onSuccess: () => { setFeedback("Your challenge is underway."); setChallengeFriends([]); refreshChallenges(); }, onError: (error) => setErrorMessage(friendlyError(error)) }), "challenge")} ><Sparkles size={14} />Start with friends</Button></div>
            {noticeFor("challenge")}
            {!acceptedFriends.length && <p className="mt-2 text-[11px] text-muted-foreground">Connect with a friend first to start a challenge.</p>}
            {challengesLoading ? <div className="mt-4 h-24 animate-pulse rounded-2xl bg-muted" /> : challengesQuery.isError ? <div className="mt-4 rounded-xl bg-error-soft p-3 text-xs text-destructive"><p>Challenges didn’t load.</p><button className="mt-1 underline" onClick={() => challengesQuery.refetch()} data-testid="button-retry-challenges">Try again</button></div> : challenges.length ? <div className="mt-4 space-y-3">
              {challenges.map((challenge) => {
                const joined = challenge.participants.some((participant) => participant.userId === currentUserId);
                const myProgress = challenge.participants.find((participant) => participant.userId === currentUserId)?.progress ?? 0;
                return <article key={challenge.id} className="rounded-2xl border border-border bg-sunset-sun-soft p-4" data-testid={`card-friend-challenge-${challenge.id}`}>
                  <div className="flex items-start justify-between gap-2"><div><h3 className="font-serif text-lg">{challenge.title}</h3><p className="mt-0.5 text-[11px] text-muted-foreground">{challengeCopy(challenge.type)} · {dateLabel(challenge.startsOn)}–{dateLabel(challenge.endsOn)}</p></div><span className="grid h-8 w-8 place-items-center rounded-xl bg-secondary text-foreground"><Sparkles size={15} /></span></div>
                  <div className="mt-3 space-y-1.5">{challenge.participants.map((participant) => <div key={participant.userId} className="flex items-center justify-between text-xs" data-testid={`row-challenge-participant-${challenge.id}-${participant.userId}`}><span className="text-foreground">{participant.displayName}</span><span className="font-semibold text-primary">{participant.progress} {challenge.type === "no-waste-week" ? "meals" : "uses"}</span></div>)}</div>
                  {joined ? <Button kind="quiet" testId={`button-log-challenge-progress-${challenge.id}`} disabled={logProgress.isPending} onClick={() => runAction(() => logProgress.mutate({ challengeId: challenge.id, data: { increment: 1 } }, { onSuccess: () => { setFeedback("A small win, counted."); refreshChallenges(); }, onError: (error) => setErrorMessage(friendlyError(error)) }), "challenge")}><Plus size={14} />Log one win <span className="text-xs text-muted-foreground">({myProgress})</span></Button> : <Button kind="outline" testId={`button-join-challenge-${challenge.id}`} disabled={joinChallenge.isPending} onClick={() => runAction(() => joinChallenge.mutate({ challengeId: challenge.id }, { onSuccess: () => { setFeedback("You joined the challenge."); refreshChallenges(); }, onError: (error) => setErrorMessage(friendlyError(error)) }), "challenge")}><UsersRound size={14} />Join challenge</Button>}
                </article>;
              })}
            </div> : <div className="mt-4 rounded-2xl border border-dashed border-border px-4 py-5 text-center"><p className="font-serif text-lg">No challenges yet.</p><p className="mt-1 text-xs leading-5 text-muted-foreground">Start one with your friends, or join when someone invites you.</p></div>}
          </section>
          <p className="flex items-start gap-2 px-2 text-[11px] leading-5 text-muted-foreground"><ShieldCheck className="mt-0.5 shrink-0" size={14} />Meal posts, comments, and recipes are shared only with accepted friends. Tap a friend, or the ⋯ on a post, to report or block.</p>
        </aside>
      </div>
    </div>
  );
}
