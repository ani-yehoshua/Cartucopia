'use client';

import { hasAiConsent, isNativeApp, setAiConsent, webOrigin } from '@/lib/platform';
import { type FormEvent, useState } from 'react';
import { AlertTriangle, AtSign, Bell, LogOut, Mail, Sparkles, Trash2, UserRound, UsersRound } from 'lucide-react';
import { getGetFriendProfileQueryKey, useDeleteAccount, useGetFriendProfile, useUpdateFriendProfile, type FriendProfile } from '@/lib/api/client';
import { useQueryClient } from '@tanstack/react-query';
import type { AuthUser, HouseholdSummary } from '@/lib/api/client';
import { supabase } from '@/lib/supabase/client';
import { revealOnMount } from '@/lib/viewport';
import { forgetAccountOnDevice } from '@/lib/device-data';
import { LeaveHousehold } from '@/components/leave-household';

function Card({ children, testId }: { children: React.ReactNode; testId: string }) {
  return <section className="mb-5 rounded-[26px] border border-border bg-card p-5 sm:p-6" data-testid={testId}>{children}</section>;
}

function CardTitle({ icon, title, note }: { icon: React.ReactNode; title: string; note: string }) {
  return <div className="mb-4 flex items-start gap-3">
    <span className="grid h-10 w-10 shrink-0 place-items-center rounded-[15px] bg-secondary text-foreground" aria-hidden="true">{icon}</span>
    <div><h2 className="serif text-[22px] leading-tight text-foreground">{title}</h2><p className="mt-1 text-[12px] leading-relaxed text-muted-foreground">{note}</p></div>
  </div>;
}

export default function AccountPage({ user, household, onSignOut }: { user: AuthUser; household: HouseholdSummary; onSignOut: () => void }) {
  const [newEmail, setNewEmail] = useState('');
  const [emailPending, setEmailPending] = useState(false);
  const [emailMessage, setEmailMessage] = useState('');
  const [emailError, setEmailError] = useState('');
  const [confirmingDelete, setConfirmingDelete] = useState(false);
  const [deleteError, setDeleteError] = useState('');
  const [aiAllowed, setAiAllowed] = useState(() => isNativeApp && hasAiConsent());
  const deleteAccount = useDeleteAccount();
  const queryClient = useQueryClient();
  const friendProfile = useGetFriendProfile();
  const updateFriendProfile = useUpdateFriendProfile();
  const [notifyError, setNotifyError] = useState('');
  const [nameDraft, setNameDraft] = useState<string | null>(null);
  const [nameMessage, setNameMessage] = useState('');
  const [nameError, setNameError] = useState('');
  const savedName = friendProfile.data?.chosenDisplayName ?? '';
  const nameValue = nameDraft ?? savedName;
  const saveName = (event: FormEvent) => {
    event.preventDefault();
    setNameMessage(''); setNameError('');
    updateFriendProfile.mutate({ data: { displayName: nameValue.trim() } }, {
      onSuccess: saved => { queryClient.setQueryData(getGetFriendProfileQueryKey(), saved); setNameDraft(null); setNameMessage(saved.chosenDisplayName ? `Friends now see you as “${saved.chosenDisplayName}”.` : 'Cleared. Friends see your username instead.'); },
      onError: () => setNameError('That didn’t save. Try again in a moment.'),
    });
  };
  // Flip the switch right away; put it back if the save fails.
  const setFriendNotice = (field: 'friendRequestsInApp' | 'friendRequestsEmail', value: boolean) => {
    const key = getGetFriendProfileQueryKey();
    const before = queryClient.getQueryData<FriendProfile>(key);
    if (before) queryClient.setQueryData<FriendProfile>(key, { ...before, [field]: value });
    setNotifyError('');
    updateFriendProfile.mutate({ data: { [field]: value } }, {
      onSuccess: saved => queryClient.setQueryData(key, saved),
      onError: () => { if (before) queryClient.setQueryData(key, before); setNotifyError('That didn’t save. Try again in a moment.'); },
    });
  };
  const sharedHousehold = household.memberCount > 1;

  const changeEmail = async (event: FormEvent) => {
    event.preventDefault();
    const email = newEmail.trim().toLowerCase();
    setEmailMessage(''); setEmailError('');
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) { setEmailError('That doesn’t look like an email address yet.'); return; }
    if (email === user.email?.toLowerCase()) { setEmailError('That’s already the email on your account.'); return; }
    setEmailPending(true);
    const { error } = await supabase.auth.updateUser(
      { email },
      { emailRedirectTo: `${webOrigin()}/auth/callback?next=/account` },
    );
    setEmailPending(false);
    if (error) { setEmailError(error.message || 'We couldn’t start the change. Try again in a moment.'); return; }
    setNewEmail('');
    setEmailMessage(`Almost done. Tap the link we sent to ${email} to confirm. If a message also arrives at ${user.email ?? 'your current address'}, confirm that one too.`);
  };

  const confirmDelete = () => {
    setDeleteError('');
    deleteAccount.mutate(undefined, {
      onSuccess: async () => {
        forgetAccountOnDevice(user.id);
        await supabase.auth.signOut({ scope: 'local' });
        window.location.href = '/';
      },
      onError: () => setDeleteError('We couldn’t delete your account just now. Nothing was removed; please try again.'),
    });
  };

  return <div data-testid="page-account">
    <div className="mb-8"><h1 className="serif text-[40px] leading-[1.08] tracking-[-.04em] md:text-[52px]">Your<br className="md:hidden"/> account.</h1><p className="mt-3 max-w-lg text-sm leading-relaxed text-muted-foreground">How you sign in to {household.name}. Your kitchen stays shared; your sign-in stays yours.</p></div>

    <Card testId="card-account-display-name">
      <CardTitle icon={<AtSign size={18}/>} title="Display name" note={friendProfile.data?.username ? `What friends see next to @${friendProfile.data.username}. Leave it empty to use your username.` : 'What friends see next to your username. Leave it empty to use your username.'}/>
      <form onSubmit={saveName} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <label className="block min-w-0"><span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[.12em] text-muted-foreground">Display name</span>
          <input value={nameValue} onChange={event => { setNameDraft(event.target.value); setNameMessage(''); setNameError(''); }} maxLength={40} autoComplete="nickname" placeholder="e.g. Lauren R." disabled={friendProfile.isLoading} className="field" data-testid="input-account-display-name"/>
        </label>
        <button type="submit" disabled={updateFriendProfile.isPending || friendProfile.isLoading || nameValue.trim() === savedName} className="bouncy inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60" data-testid="button-account-save-display-name">{updateFriendProfile.isPending ? 'Saving…' : 'Save name'}</button>
      </form>
      {nameMessage && <p role="status" className="mt-3 rounded-xl bg-success-soft px-3 py-2.5 text-[12px] leading-relaxed text-success" data-testid="status-account-display-name">{nameMessage}</p>}
      {nameError && <p role="alert" className="mt-3 rounded-xl bg-destructive/10 px-3 py-2.5 text-[12px] leading-relaxed text-destructive" data-testid="status-account-display-name-error">{nameError}</p>}
    </Card>

    <Card testId="card-account-email">
      <CardTitle icon={<Mail size={18}/>} title="Email" note={`You sign in with a code sent to ${user.email ?? 'your email'}.`}/>
      <form onSubmit={event => void changeEmail(event)} className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_auto] sm:items-end">
        <label className="block"><span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[.12em] text-muted-foreground">New email</span>
          <input type="email" inputMode="email" autoComplete="email" value={newEmail} onChange={event => setNewEmail(event.target.value)} placeholder="you@example.com" className="field" data-testid="input-account-new-email"/>
        </label>
        <button type="submit" disabled={emailPending || !newEmail.trim()} className="bouncy inline-flex min-h-11 shrink-0 items-center justify-center gap-2 rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground disabled:opacity-60" data-testid="button-account-change-email">{emailPending ? 'Sending…' : 'Change email'}</button>
      </form>
      {emailMessage && <p role="status" className="mt-3 rounded-xl bg-success-soft px-3 py-2.5 text-[12px] leading-relaxed text-success" data-testid="status-account-email">{emailMessage}</p>}
      {emailError && <p role="alert" className="mt-3 rounded-xl bg-destructive/10 px-3 py-2.5 text-[12px] leading-relaxed text-destructive" data-testid="status-account-email-error">{emailError}</p>}
    </Card>

    {isNativeApp && <Card testId="card-account-ai">
      <CardTitle icon={<Sparkles size={18}/>} title="Photo and link reading" note="Grocery, receipt and recipe photos, recipe links, and meal ideas are read by Google Gemini, only when you use them."/>
      <label className="flex min-h-10 cursor-pointer items-center justify-between gap-3 text-[12px] text-sunset-denim">
        <span className="font-bold">{aiAllowed ? 'Allowed' : 'Ask me first'}</span>
        <input type="checkbox" role="switch" checked={aiAllowed} onChange={event => { setAiConsent(event.target.checked); setAiAllowed(event.target.checked); }} className="h-5 w-9 cursor-pointer accent-[#D87163]" data-testid="switch-account-ai"/>
      </label>
    </Card>}

    <Card testId="card-account-friend-requests">
      <CardTitle icon={<Bell size={18}/>} title="Friend requests" note="How you hear when someone wants to be friends. Turn both off and requests still wait on your Friends tab."/>
      {friendProfile.isLoading ? <div className="h-20 animate-pulse rounded-2xl bg-muted"/> : friendProfile.isError ? <p role="alert" className="text-[12px] text-destructive">We couldn’t load these settings. <button type="button" className="underline" onClick={() => friendProfile.refetch()}>Try again</button></p> : <div className="divide-y divide-border/60">
        <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 text-[13px] text-sunset-denim"><span><span className="block font-bold">In the app</span><span className="block text-[12px] text-muted-foreground">A badge on the Friends tab.</span></span>
          <input type="checkbox" role="switch" checked={friendProfile.data?.friendRequestsInApp ?? true} onChange={event => setFriendNotice('friendRequestsInApp', event.target.checked)} className="h-5 w-9 cursor-pointer accent-[#D87163]" data-testid="switch-friend-requests-in-app"/></label>
        <label className="flex min-h-12 cursor-pointer items-center justify-between gap-3 text-[13px] text-sunset-denim"><span><span className="block font-bold">By email</span><span className="block text-[12px] text-muted-foreground">To {user.email ?? 'your email'}, at most one every 12 hours.</span></span>
          <input type="checkbox" role="switch" checked={friendProfile.data?.friendRequestsEmail ?? true} onChange={event => setFriendNotice('friendRequestsEmail', event.target.checked)} className="h-5 w-9 cursor-pointer accent-[#D87163]" data-testid="switch-friend-requests-email"/></label>
      </div>}
      {notifyError && <p role="alert" className="mt-3 rounded-xl bg-destructive/10 px-3 py-2.5 text-[12px] text-destructive" data-testid="status-friend-requests-error">{notifyError}</p>}
    </Card>

    <Card testId="card-account-household">
      <CardTitle icon={<UsersRound size={18}/>} title="Your household" note={sharedHousehold ? `You share ${household.name} with ${household.memberCount - 1 === 1 ? 'one other person' : `${household.memberCount - 1} others`}. Leave it to start your own kitchen or join another.` : `You’re the only one in ${household.name} so far. Leave it to join someone else’s kitchen.`}/>
      <LeaveHousehold household={household} userId={user.id}/>
    </Card>

    <Card testId="card-account-sign-out">
      <CardTitle icon={<UserRound size={18}/>} title="Sign out" note="Leave this phone signed out. Your kitchen is saved and waiting when you sign back in."/>
      <button onClick={onSignOut} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-primary" data-testid="button-account-sign-out"><LogOut size={16}/>Sign out</button>
    </Card>

    <Card testId="card-account-delete">
      <CardTitle icon={<Trash2 size={18}/>} title="Delete account" note="Permanently remove your sign-in and everything that’s only yours: friends, meal posts, comments, and photos you kept."/>
      {!confirmingDelete ? <button onClick={() => setConfirmingDelete(true)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-destructive/40 bg-card px-5 text-sm font-semibold text-destructive hover:bg-destructive/10" data-testid="button-account-delete">
        <Trash2 size={16}/>Delete my account
      </button> : <div ref={revealOnMount} className="rounded-2xl border border-destructive/30 bg-destructive/10 p-4" role="alertdialog" aria-labelledby="account-delete-title" data-testid="panel-account-delete-confirm">
        <p id="account-delete-title" className="flex items-center gap-2 text-sm font-bold text-destructive"><AlertTriangle size={16}/>This can’t be undone.</p>
        <p className="mt-2 text-[12px] leading-relaxed text-foreground">{sharedHousehold
          ? `${household.name} stays with the ${household.memberCount - 1 === 1 ? 'other member' : `other ${household.memberCount - 1} members`}, along with the pantry, meals, and lists you share. You’ll just leave it.`
          : `You’re the only one in ${household.name}, so the whole kitchen goes too: pantry, meals, lists, spending, and saved receipts.`}</p>
        <div className="mt-4 flex flex-wrap gap-2">
          <button onClick={confirmDelete} disabled={deleteAccount.isPending} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-destructive px-5 text-sm font-semibold text-destructive-foreground disabled:opacity-60" data-testid="button-account-delete-confirm">{deleteAccount.isPending ? 'Deleting…' : 'Yes, delete my account'}</button>
          <button onClick={() => setConfirmingDelete(false)} disabled={deleteAccount.isPending} className="inline-flex min-h-11 items-center justify-center rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground" data-testid="button-account-delete-cancel">Keep my account</button>
        </div>
        {deleteError && <p role="alert" className="mt-3 text-[12px] font-semibold text-destructive" data-testid="status-account-delete-error">{deleteError}</p>}
      </div>}
    </Card>
  </div>;
}
