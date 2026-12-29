'use client';

import { apiUrl, webOrigin } from '@/lib/platform';
import { useEffect, useId, useState, type FormEvent, type ReactNode } from 'react';
import type {
  AuthUser,
  HouseholdStateEnvelope,
  HouseholdSummary,
} from '@/lib/api/client';
import { supabase } from '@/lib/supabase/client';
import {
  ArrowRight,
  Check,
  ChefHat,
  CircleAlert,
  Clock3,
  Copy,
  House,
  LockKeyhole,
  LogIn,
  LogOut,
  Mail,
  ShieldCheck,
  ShoppingBasket,
  Sparkles,
  UsersRound,
} from 'lucide-react';

export type HouseholdAccessMode =
  | 'welcome'
  | 'household-setup'
  | 'shared-data-setup'
  | 'local-import';

export type HouseholdPendingAction =
  | 'sign-in'
  | 'sign-out'
  | 'create-household'
  | 'join-household'
  | 'initialize-shared-data'
  | 'import-local-data'
  | 'use-shared-copy'
  | 'retry'
  | null;

export type HouseholdAccessNotice = 'already-joined' | 'expired-invite' | null;

export interface LocalImportCounts {
  pantryItems: number;
  savedRecipes: number;
  plannedDinners: number;
  shoppingItems: number;
  foodUseEvents?: number;
}

export interface HouseholdAccessScreenProps {
  mode: HouseholdAccessMode;
  user: AuthUser | null;
  household: HouseholdSummary | null;
  householdState?: HouseholdStateEnvelope | null;
  importCounts?: LocalImportCounts | null;
  pendingAction?: HouseholdPendingAction;
  invitePrefill?: string;
  name: string;
  onNameChange: (value: string) => void;
  inviteCode: string;
  onInviteCodeChange: (value: string) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onCreateHousehold: (name: string) => void;
  onJoinHousehold: (inviteCode: string) => void;
  onInitializeSharedData: () => void;
  onImportLocalData: () => void;
  onUseSharedCopy: () => void;
  onRetry: () => void;
  /** Open the email-code form straight away (the intro's Sign in button). */
  startWithEmailSignIn?: boolean;
  errorMessage?: string | null;
  notice?: HouseholdAccessNotice;
}

const formatCount = (count: number, singular: string, plural = `${singular}s`) =>
  `${count} ${count === 1 ? singular : plural}`;

function BrandMark() {
  return (
    <div
      className="grid h-11 w-11 place-items-center rounded-[16px] bg-primary text-foreground shadow-[0_7px_16px_rgba(30,47,79,.15)]"
      aria-hidden="true"
    >
      <ShoppingBasket size={22} strokeWidth={1.8} />
    </div>
  );
}

function MiniKitchenIllustration() {
  return (
    <div
      className="relative hidden h-[216px] w-[232px] shrink-0 md:block"
      aria-hidden="true"
    >
      <div className="absolute right-2 top-3 h-[190px] w-[190px] rounded-full bg-secondary/45" />
      <div className="absolute right-0 top-[25px] h-[176px] w-[176px] rounded-full border border-sunset-coral/45" />
      <div className="absolute right-[48px] top-[45px] grid h-[120px] w-[120px] place-items-center rounded-[34px] bg-background text-success shadow-[0_15px_28px_rgba(30,47,79,.11)] rotate-[-7deg]">
        <House size={46} strokeWidth={1.45} />
      </div>
      <span className="absolute left-1 top-[52px] grid h-12 w-12 place-items-center rounded-2xl bg-primary text-foreground rotate-[8deg]">
        <ChefHat size={24} strokeWidth={1.6} />
      </span>
      <span className="absolute bottom-3 left-[39px] grid h-11 w-11 place-items-center rounded-[15px] bg-sunset-coral text-foreground rotate-[-9deg]">
        <Sparkles size={21} strokeWidth={1.6} />
      </span>
      <span className="absolute right-0 top-[26px] h-3 w-3 rounded-full bg-sunset-coral-soft" />
      <span className="absolute bottom-8 right-1 h-2.5 w-2.5 rounded-full bg-success-soft" />
    </div>
  );
}

function AccountLine({
  user,
  onSignOut,
  busy,
}: {
  user: AuthUser;
  onSignOut: () => void;
  busy: boolean;
}) {
  const displayName =
    [user.firstName, user.lastName].filter(Boolean).join(' ') || user.email || 'Your account';

  return (
    <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-card px-4 py-3">
      <div className="min-w-0">
        <p className="text-[10px] font-bold uppercase tracking-[.16em] text-muted-foreground">
          Signed in as
        </p>
        <p className="mt-0.5 truncate text-sm font-semibold text-foreground" data-testid="text-account-name">
          {displayName}
        </p>
      </div>
      <button
        type="button"
        onClick={onSignOut}
        disabled={busy}
        className="inline-flex shrink-0 items-center gap-1.5 rounded-full px-3 py-2 text-xs font-semibold text-muted-foreground transition hover:bg-sunset-sun-soft disabled:cursor-wait disabled:opacity-55"
        data-testid="button-sign-out"
      >
        <LogOut size={14} />
        Sign out
      </button>
    </div>
  );
}

function StatusMessage({ children, tone = 'info' }: { children: ReactNode; tone?: 'info' | 'error' }) {
  return (
    <div
      role={tone === 'error' ? 'alert' : 'status'}
      data-testid={tone === 'error' ? 'status-error' : 'status-notice'}
      className={`flex gap-2.5 rounded-2xl border px-4 py-3 text-[13px] leading-relaxed ${
        tone === 'error'
          ? 'border-destructive bg-error-soft text-destructive'
          : 'border-success bg-success-soft text-success'
      }`}
    >
      {tone === 'error' ? (
        <CircleAlert className="mt-0.5 shrink-0" size={17} />
      ) : (
        <Check className="mt-0.5 shrink-0" size={17} />
      )}
      <span>{children}</span>
    </div>
  );
}

function ActionButton({
  children,
  onClick,
  busy,
  pending,
  testId,
  type = 'button',
}: {
  children: ReactNode;
  onClick?: () => void;
  busy: boolean;
  pending?: boolean;
  testId: string;
  type?: 'button' | 'submit';
}) {
  return (
    <button
      type={type}
      onClick={onClick}
      disabled={busy}
      data-testid={testId}
      aria-busy={pending || undefined}
        className="group inline-flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary px-5 py-3 text-sm font-bold text-primary-foreground shadow-[0_8px_18px_rgba(30,47,79,.17)] transition duration-200 hover:-translate-y-0.5 hover:bg-secondary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/25 disabled:cursor-wait disabled:opacity-60 disabled:hover:translate-y-0"
    >
      {pending ? (
        <span className="h-4 w-4 animate-pulse rounded-full bg-secondary/80" aria-hidden="true" />
      ) : null}
      {children}
      {!pending && <ArrowRight className="transition-transform group-hover:translate-x-0.5" size={16} />}
    </button>
  );
}


/** App Review's demo account: a fixed 10-digit code the server checks (see lib/server/routes/review-sign-in.ts). */
async function reviewSignIn(email: string, code: string): Promise<boolean> {
  try {
    const response = await fetch(apiUrl('/api/auth/review-sign-in'), { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ email, code }) });
    if (!response.ok) return false;
    const { tokenHash } = await response.json() as { tokenHash?: string };
    if (!tokenHash) return false;
    const { error } = await supabase.auth.verifyOtp({ token_hash: tokenHash, type: 'email' });
    return !error;
  } catch {
    return false;
  }
}

function EmailCodeSignIn({ onCancel }: { onCancel: () => void }) {
  const emailId = useId();
  const codeId = useId();
  const [step, setStep] = useState<'email' | 'code'>('email');
  useEffect(() => { window.scrollTo(0, 0); }, [step]);
  const [email, setEmail] = useState('');
  const [code, setCode] = useState('');
  const [pending, setPending] = useState(false);
  const [error, setError] = useState('');
  const [notice, setNotice] = useState('');

  const sendCode = async (event?: FormEvent<HTMLFormElement>) => {
    event?.preventDefault();
    const trimmed = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmed)) {
      setError('Enter the email address you use for Cartucopia.');
      return;
    }
    setPending(true);
    setError('');
    setNotice('');
    const { error: sendError } = await supabase.auth.signInWithOtp({
      email: trimmed,
      options: {
        shouldCreateUser: true,
        emailRedirectTo: `${webOrigin()}/auth/callback?next=${encodeURIComponent(window.location.pathname + window.location.search)}`,
      },
    });
    setPending(false);
    if (sendError) {
      setError(sendError.message);
      return;
    }
    setStep('code');
    setCode('');
    setNotice(`We sent a sign-in code to ${trimmed}.`);
  };

  const verifyCode = async (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const token = code.replace(/\s+/g, '');
    if (!/^\d{6,10}$/.test(token)) {
      setError('Enter the code from your email.');
      return;
    }
    setPending(true);
    setError('');
    const { error: verifyError } = await supabase.auth.verifyOtp({
      email: email.trim(),
      token,
      type: 'email',
    });
    if (verifyError && token.length === 10 && await reviewSignIn(email.trim(), token)) { setPending(false); return; }
    setPending(false);
    if (verifyError) {
      setError('That code is invalid or expired. Request a new one.');
      setCode('');
    }
    // On success, useAuth hears SIGNED_IN and opens the kitchen.
  };

  return (
    <div className="space-y-3">
      {error && <StatusMessage tone="error">{error}</StatusMessage>}
      {notice && !error && <StatusMessage>{notice}</StatusMessage>}
      {step === 'email' ? (
        <form onSubmit={(event) => void sendCode(event)} className="space-y-3">
          <label htmlFor={emailId} className="block text-xs font-bold text-foreground">
            Your email
          </label>
          <input
            id={emailId}
            type="email"
            autoComplete="email"
            inputMode="email"
            value={email}
            onChange={(event) => setEmail(event.target.value)}
            className="field"
            placeholder="you@example.com"
            data-testid="input-sign-in-email"
            autoFocus
          />
          <ActionButton type="submit" busy={pending} pending={pending} testId="button-send-sign-in-code">
            <Mail size={16} />
            Email me a sign-in code
          </ActionButton>
        </form>
      ) : (
        <form onSubmit={(event) => void verifyCode(event)} className="space-y-3">
          <label htmlFor={codeId} className="block text-xs font-bold text-foreground">
            Sign-in code
          </label>
          <input
            id={codeId}
            type="text"
            autoComplete="one-time-code"
            inputMode="numeric"
            value={code}
            onChange={(event) => setCode(event.target.value)}
            className="field text-center tracking-[.3em]"
            placeholder="123456"
            data-testid="input-sign-in-code"
            autoFocus
          />
          <ActionButton type="submit" busy={pending} pending={pending} testId="button-verify-sign-in-code">
            <LogIn size={16} />
            Sign in to Cartucopia
          </ActionButton>
          <p className="text-center text-[11px] text-muted-foreground">
            <button
              type="button"
              onClick={() => void sendCode()}
              disabled={pending}
              className="font-bold underline decoration-current/40 underline-offset-2 disabled:opacity-50"
              data-testid="button-resend-sign-in-code"
            >
              Send a new code
            </button>
            {' · '}
            <button
              type="button"
              onClick={() => { setStep('email'); setError(''); setNotice(''); }}
              disabled={pending}
              className="font-bold underline decoration-current/40 underline-offset-2 disabled:opacity-50"
              data-testid="button-change-sign-in-email"
            >
              Use a different email
            </button>
          </p>
        </form>
      )}
      <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
        <button
          type="button"
          onClick={onCancel}
          disabled={pending}
          className="font-semibold underline decoration-current/40 underline-offset-2 disabled:opacity-50"
          data-testid="button-cancel-sign-in"
        >
          Back
        </button>
      </p>
    </div>
  );
}

export function HouseholdAccessScreen({
  mode,
  user,
  household,
  householdState,
  importCounts,
  pendingAction = null,
  invitePrefill,
  name,
  onNameChange,
  inviteCode,
  onInviteCodeChange,
  onSignIn,
  onSignOut,
  onCreateHousehold,
  onJoinHousehold,
  onInitializeSharedData,
  onImportLocalData,
  onUseSharedCopy,
  onRetry,
  startWithEmailSignIn = false,
  errorMessage,
  notice = null,
}: HouseholdAccessScreenProps) {
  const nameId = useId();
  const inviteId = useId();
  const busy = pendingAction !== null;
  const joined = Boolean(household);
  const [emailSignIn, setEmailSignIn] = useState(startWithEmailSignIn);
  // Each sign-in and setup screen opens at its top.
  useEffect(() => { window.scrollTo(0, 0); }, [mode, emailSignIn]);

  const copy = {
    welcome: {
      title: <>Cook more,<br className="hidden sm:block" /> toss less.</>,
      description:
        'Keep your pantry, dinner plans, and shopping list in one shared home. Everyone gets their own sign-in; the kitchen stays together.',
    },
    'household-setup': {
      title: <>Who’s in your<br className="hidden sm:block" /> kitchen?</>,
      description:
        'Create a household for your people, or join one with an invite. Your pantry and plans will be shared with the whole household.',
    },
    'shared-data-setup': {
      title: <>Let’s set up<br className="hidden sm:block" /> your shelves.</>,
      description:
        'Choose a starting point for the shared pantry. Your own sign-in stays private; only kitchen data is shared.',
    },
    'local-import': {
      title: <>Your little<br className="hidden sm:block" /> kitchen, together.</>,
      description:
        'There’s some Cartucopia data on this device. You can bring it into the shared kitchen, or start with the household’s shared copy.',
    },
  }[mode];

  const handleCreate = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedName = name.trim();
    if (trimmedName && !busy) onCreateHousehold(trimmedName);
  };

  const handleJoin = (event: FormEvent<HTMLFormElement>) => {
    event.preventDefault();
    const trimmedCode = inviteCode.trim();
    if (trimmedCode && !busy) onJoinHousehold(trimmedCode);
  };

  const importSummary = importCounts
    ? [
        [importCounts.pantryItems, 'pantry item', 'pantry items'],
        [importCounts.savedRecipes, 'saved recipe', 'saved recipes'],
        [importCounts.plannedDinners, 'planned dinner', 'planned dinners'],
        [importCounts.shoppingItems, 'shopping-list item', 'shopping-list items'],
      ] as const
    : null;

  return (
    <main className="min-h-[100dvh] overflow-x-clip px-4 pb-6 pt-[max(1.25rem,calc(env(safe-area-inset-top)+.5rem))] text-foreground sm:px-6 sm:pb-10 sm:pt-[max(2.5rem,calc(env(safe-area-inset-top)+.5rem))]">
      <div className="mx-auto flex w-full max-w-[1080px] flex-col">
        <header className="flex items-center justify-between">
          <div className="flex items-center gap-3" data-testid="text-brand">
            <BrandMark />
            <div>
              <p className="serif text-[22px] leading-none tracking-[-.04em]">Cartucopia</p>
              <p className="mt-1 text-[9px] font-bold uppercase tracking-[.19em] text-muted-foreground">
                your little kitchen helper
              </p>
            </div>
          </div>
          <span className="hidden items-center gap-1.5 rounded-full border border-border bg-card/80 px-3 py-2 text-[11px] font-semibold text-muted-foreground sm:inline-flex">
            <LockKeyhole size={13} />
            A private sign-in for every cook
          </span>
        </header>

        <section className="grid items-center gap-6 pb-6 pt-7 md:grid-cols-[1fr_232px] md:gap-8 md:py-14">
          <div className="page-enter">
            <h1 className="serif max-w-[640px] text-[43px] leading-[1.02] tracking-[-.05em] text-foreground sm:text-[58px] md:text-[68px]">
              {copy.title}
            </h1>
            <p className="mt-5 max-w-[520px] text-[14px] leading-[1.8] text-muted-foreground sm:text-[15px]">
              {copy.description}
            </p>
            <div className="mt-6 flex items-center gap-2 text-[12px] font-medium text-success">
              <ShieldCheck size={16} strokeWidth={1.8} />
              Personal accounts. Shared kitchen.
            </div>
          </div>
          <MiniKitchenIllustration />

          <div className="swipe-card rounded-[28px] border border-border bg-card p-5 shadow-[0_24px_60px_rgba(99,70,88,.09)] sm:p-7 md:col-span-2 md:mt-1">
            <div className="grid gap-6 md:grid-cols-[.82fr_1.18fr] md:gap-8">
              <div className="flex flex-col justify-center">
                <div className="mb-3 flex h-10 w-10 items-center justify-center rounded-[14px] bg-sunset-sun-soft text-muted-foreground">
                  {mode === 'welcome' ? <UsersRound size={19} /> : <House size={19} />}
                </div>
                <h2 className="serif text-[25px] leading-tight tracking-[-.03em]" data-testid="text-screen-heading">
                  {mode === 'welcome'
                    ? 'Come on in.'
                    : mode === 'household-setup'
                      ? 'Start with your people.'
                      : mode === 'local-import'
                        ? 'Pick your starting shelf.'
                        : household
                          ? `${household.name} is ready.`
                          : 'Set up the shared shelf.'}
                </h2>
                <p className="mt-2 max-w-sm text-[12px] leading-relaxed text-muted-foreground">
                  {mode === 'welcome'
                    ? 'Sign in to find your household, or create one for the people you cook with.'
                    : mode === 'household-setup'
                      ? 'One household, separate accounts, and a plan everyone can see.'
                      : mode === 'local-import'
                        ? 'Your choice is in your hands. Nothing is moved until you choose.'
                        : 'Give everyone one place to keep track of what’s in the fridge.'}
                </p>
              </div>

              <div className="space-y-4">
                {user && <AccountLine user={user} onSignOut={onSignOut} busy={busy} />}

                {errorMessage && (
                  <StatusMessage tone="error">
                    <span>{errorMessage}</span>
                    <button
                      type="button"
                      onClick={onRetry}
                      disabled={busy}
                      data-testid="button-retry"
                      className="ml-1 inline-flex shrink-0 items-center gap-1 font-bold underline decoration-current/40 underline-offset-2 disabled:opacity-50"
                    >
                      Try again
                    </button>
                  </StatusMessage>
                )}

                {notice === 'already-joined' && (
                  <StatusMessage>
                    You’re already part of a household. We’ve refreshed your shared kitchen details.
                  </StatusMessage>
                )}
                {notice === 'expired-invite' && (
                  <StatusMessage tone="error">
                    That invite has expired. Ask someone in the household for a fresh invite code.
                  </StatusMessage>
                )}

                {mode === 'welcome' && !user && emailSignIn && (
                  <EmailCodeSignIn onCancel={() => setEmailSignIn(false)} />
                )}

                {mode === 'welcome' && !user && !emailSignIn && (
                  <div className="space-y-3">
                    <ActionButton
                      onClick={() => { onSignIn(); setEmailSignIn(true); }}
                      busy={busy}
                      pending={pendingAction === 'sign-in'}
                      testId="button-sign-in"
                    >
                      <LogIn size={16} />
                      Sign in to Cartucopia
                    </ActionButton>
                    <p className="text-center text-[11px] leading-relaxed text-muted-foreground">
                      Your account is yours. Your kitchen is shared with your household.
                    </p>
                  </div>
                )}

                {mode === 'welcome' && user && !joined && (
                  <div className="space-y-3">
                    <ActionButton
                      onClick={() => onRetry()}
                      busy={busy}
                      pending={pendingAction === 'retry'}
                      testId="button-find-household"
                    >
                      <House size={16} />
                      Check for my household
                    </ActionButton>
                    <p className="text-center text-[11px] text-muted-foreground">
                      No household found? Set one up to continue.
                    </p>
                  </div>
                )}

                {(mode === 'household-setup' || (mode === 'welcome' && user && !joined)) && (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <form onSubmit={handleCreate} className="space-y-2.5">
                      <label htmlFor={nameId} className="block text-xs font-bold text-foreground">
                        Create a household
                      </label>
                      <input
                        id={nameId}
                        value={name}
                        onChange={(event) => onNameChange(event.currentTarget.value)}
                        maxLength={80}
                        autoComplete="organization"
                        placeholder="e.g. The Sunday Cooks"
                        className="field"
                        disabled={busy}
                        data-testid="input-household-name"
                      />
                      <button
                        type="submit"
                        disabled={busy || !name.trim()}
                        data-testid="button-create-household"
                        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-primary bg-primary px-4 py-2.5 text-xs font-bold text-primary-foreground transition hover:bg-secondary focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/20 disabled:cursor-wait disabled:opacity-50"
                      >
                        {pendingAction === 'create-household' ? 'Setting up…' : 'Create household'}
                        {pendingAction !== 'create-household' && <ArrowRight size={14} />}
                      </button>
                    </form>
                    <form onSubmit={handleJoin} className="space-y-2.5">
                      <label htmlFor={inviteId} className="block text-xs font-bold text-foreground">
                        Join with an invite
                      </label>
                      <input
                        id={inviteId}
                        value={inviteCode}
                        onChange={(event) => onInviteCodeChange(event.currentTarget.value)}
                        placeholder={invitePrefill || 'Paste your invite code'}
                        autoComplete="off"
                        spellCheck={false}
                        className="field"
                        disabled={busy}
                        data-testid="input-invite-code"
                      />
                      <button
                        type="submit"
                        disabled={busy || !inviteCode.trim()}
                        data-testid="button-join-household"
                        className="inline-flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-destructive/25 bg-error-soft px-4 py-2.5 text-xs font-bold text-destructive transition hover:bg-sunset-coral-soft focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-destructive/20 disabled:cursor-wait disabled:opacity-50"
                      >
                        {pendingAction === 'join-household' ? 'Joining…' : 'Join household'}
                        {pendingAction !== 'join-household' && <ArrowRight size={14} />}
                      </button>
                    </form>
                  </div>
                )}

                {mode === 'shared-data-setup' && (
                  <div className="space-y-3">
                    {household && (
                      <div className="flex items-center justify-between rounded-2xl bg-sunset-sun-soft px-4 py-3">
                        <div className="flex items-center gap-2.5">
                          <div className="grid h-9 w-9 place-items-center rounded-xl bg-card text-muted-foreground">
                            <UsersRound size={17} />
                          </div>
                          <div>
                            <p className="text-sm font-bold">{household.name}</p>
                            <p className="text-[11px] text-muted-foreground">
                              {formatCount(household.memberCount, 'member')} in this kitchen
                            </p>
                          </div>
                        </div>
                        <span className="rounded-full bg-success-soft px-2.5 py-1 text-[10px] font-bold text-success">
                          {household.role}
                        </span>
                      </div>
                    )}
                    {householdState?.initialized ? (
                      <div className="space-y-2">
                        <StatusMessage>
                          Your household already has a shared pantry and meal plan.
                        </StatusMessage>
                        <ActionButton
                          onClick={onUseSharedCopy}
                          busy={busy}
                          pending={pendingAction === 'use-shared-copy'}
                          testId="button-use-shared-copy"
                        >
                          <Copy size={16} />
                          Use the shared kitchen
                        </ActionButton>
                      </div>
                    ) : (
                      <>
                        {importCounts && (
                          <div className="rounded-2xl border border-secondary/40 bg-warning-soft p-4" data-testid="section-first-import-summary">
                            <p className="text-xs font-bold text-foreground">This device has kitchen data</p>
                            <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                              Choose whether to bring it into this new shared kitchen. Nothing is copied until you choose.
                            </p>
                            <p className="mt-2 text-[11px] font-semibold text-muted-foreground" data-testid="text-first-import-counts">
                              {formatCount(importCounts.pantryItems, 'pantry item')} · {formatCount(importCounts.savedRecipes, 'saved recipe')} · {formatCount(importCounts.shoppingItems, 'shopping-list item')}
                            </p>
                          </div>
                        )}
                        {importCounts && (
                          <ActionButton
                            onClick={onImportLocalData}
                            busy={busy}
                            pending={pendingAction === 'import-local-data'}
                            testId="button-import-local-data"
                          >
                            <ArrowRight size={16} />
                            Import this device’s data
                          </ActionButton>
                        )}
                        <ActionButton
                          onClick={onInitializeSharedData}
                          busy={busy}
                          pending={pendingAction === 'initialize-shared-data'}
                          testId="button-initialize-shared-data"
                        >
                          <ShoppingBasket size={16} />
                          {importCounts ? 'Start with an empty kitchen' : 'Start a shared pantry'}
                        </ActionButton>
                      </>
                    )}
                    {householdState && (
                      <p className="text-center text-[10px] text-muted-foreground" data-testid="status-household-revision">
                        Shared kitchen · revision {householdState.revision}
                      </p>
                    )}
                  </div>
                )}

                {mode === 'local-import' && (
                  <div className="space-y-3">
                    <div className="rounded-2xl border border-secondary/40 bg-warning-soft p-4">
                      <div className="flex items-start gap-2.5">
                        <div className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-card text-warning">
                          <Clock3 size={16} />
                        </div>
                        <div>
                          <p className="text-xs font-bold text-foreground" data-testid="text-local-import-summary-title">
                            A quick, private summary
                          </p>
                          <p className="mt-1 text-[11px] leading-relaxed text-muted-foreground">
                            Only counts are shown here—no item names or personal details.
                          </p>
                        </div>
                      </div>
                      {importSummary ? (
                        <ul className="mt-3 grid grid-cols-2 gap-x-3 gap-y-2 border-t border-secondary/40 pt-3">
                          {importSummary.map(([count, singular, plural]) => (
                            <li
                              key={singular}
                              className="text-[11px] font-medium text-muted-foreground"
                              data-testid={`text-import-count-${singular.replaceAll(' ', '-')}`}
                            >
                              <span className="font-bold text-foreground">{count}</span>{' '}
                              {count === 1 ? singular : plural}
                            </li>
                          ))}
                          {typeof importCounts?.foodUseEvents === 'number' && (
                            <li className="col-span-2 text-[11px] font-medium text-muted-foreground" data-testid="text-import-count-food-use-events">
                              <span className="font-bold text-foreground">{importCounts.foodUseEvents}</span>{' '}
                              {formatCount(importCounts.foodUseEvents, 'food-use event')}
                            </li>
                          )}
                        </ul>
                      ) : (
                        <p className="mt-3 border-t border-secondary/40 pt-3 text-[11px] text-muted-foreground" data-testid="status-import-counts-unavailable">
                          No local items were found to summarize.
                        </p>
                      )}
                    </div>
                    <ActionButton
                      onClick={onImportLocalData}
                      busy={busy}
                      pending={pendingAction === 'import-local-data'}
                      testId="button-import-local-data"
                    >
                      <ArrowRight size={16} />
                      Bring my data into this kitchen
                    </ActionButton>
                    <button
                      type="button"
                      onClick={onUseSharedCopy}
                      disabled={busy}
                      data-testid="button-keep-shared-copy"
                      className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-border bg-card px-4 py-2.5 text-xs font-bold text-muted-foreground transition hover:bg-sunset-sun-soft focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-primary/15 disabled:cursor-wait disabled:opacity-50"
                    >
                      {pendingAction === 'use-shared-copy' ? 'Opening shared kitchen…' : 'Keep the shared copy instead'}
                    </button>
                  </div>
                )}
              </div>
            </div>
          </div>
        </section>

        <footer className="flex flex-col items-center justify-between gap-3 border-t border-border py-4 text-center text-[10px] text-muted-foreground sm:flex-row sm:text-left">
          <p>Good things grow when the kitchen shares.</p>
          <p className="inline-flex items-center gap-1.5">
            <LockKeyhole size={12} />
            Your account is always your own.
          </p>
        </footer>
      </div>
    </main>
  );
}

export default HouseholdAccessScreen;
