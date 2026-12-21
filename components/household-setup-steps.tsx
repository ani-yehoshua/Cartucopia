'use client';

import { useState } from 'react';
import { useScrollLock } from '@/lib/viewport';
import { BodyPortal } from '@/components/body-portal';
import { ArrowRight, Check, Copy, Heart, LoaderCircle, Mail, Plus, ShoppingBasket, Sparkles } from 'lucide-react';
import { STORE_CHOICES, cleanStoreName, householdStores } from '@/lib/grocery-stores';

const GOAL_EMOJI = ['✈️', '🏖️', '🎄', '🚗', '🏡', '🐶'];

type Step = 'invite' | 'store' | 'goal';

export function HouseholdSetupSteps({
  householdName, memberCount, inviteUrl, invitePending, inviteError, inviteNotice, onCreateInvite,
  stores, weeklyBudget, onSavePrefs, onSaveGoal, onFinish,
}: {
  householdName: string;
  memberCount: number;
  inviteUrl: string;
  invitePending: boolean;
  inviteError: string;
  /** What happened to an emailed invite. */
  inviteNotice: string;
  onCreateInvite: (email?: string) => void;
  /** The household's stores so far, usual store first. */
  stores: string[];
  weeklyBudget: number;
  onSavePrefs: (prefs: { stores: string[]; weeklyBudget: number }) => void;
  onSaveGoal: (goal: { name: string; emoji: string; targetAmount: number }) => void;
  onFinish: () => void;
}) {
  const [step, setStep] = useState<Step>(memberCount > 1 ? 'store' : 'invite');
  const [copied, setCopied] = useState(false);
  const [inviteEmail, setInviteEmail] = useState('');
  const emailLooksRight = /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(inviteEmail.trim());
  // In the order they were picked: the first is the usual stop.
  const [storeChoices, setStoreChoices] = useState<string[]>(() => householdStores({ store: stores[0] ?? '', stores }));
  const [extraStores, setExtraStores] = useState<string[]>(() => stores.filter((name) => !STORE_CHOICES.includes(name)));
  const [newStore, setNewStore] = useState('');
  const [budget, setBudget] = useState(String(weeklyBudget || 85));
  const [goalName, setGoalName] = useState('');
  const [goalEmoji, setGoalEmoji] = useState('✈️');
  const [goalTarget, setGoalTarget] = useState('');
  const [error, setError] = useState('');
  useScrollLock();
  const steps: Step[] = ['invite', 'store', 'goal'];
  const index = steps.indexOf(step);

  const copy = async () => {
    try { await navigator.clipboard.writeText(inviteUrl); setCopied(true); } catch { setCopied(false); }
  };
  const shareInvite = async () => {
    if (navigator.share) {
      try { await navigator.share({ title: `Join ${householdName} on Cartucopia`, url: inviteUrl }); return; } catch { /* fall back to copy */ }
    }
    await copy();
  };
  const savePrefs = () => {
    const amount = Number(budget);
    if (!storeChoices.length) { setError('Pick at least one place you shop.'); return; }
    if (!Number.isFinite(amount) || amount < 0) { setError('Enter a weekly budget, even a rough one.'); return; }
    setError('');
    onSavePrefs({ stores: storeChoices, weeklyBudget: Math.round(amount) });
    setStep('goal');
  };
  const toggleStore = (name: string) => {
    setError('');
    setStoreChoices((current) => current.some((item) => item.toLocaleLowerCase() === name.toLocaleLowerCase())
      ? current.filter((item) => item.toLocaleLowerCase() !== name.toLocaleLowerCase())
      : [...current, name]);
  };
  const addStore = () => {
    const name = cleanStoreName(newStore);
    if (!name) return;
    const known = [...STORE_CHOICES, ...extraStores].find((item) => item.toLocaleLowerCase() === name.toLocaleLowerCase());
    if (!known) setExtraStores((current) => [...current, name]);
    setStoreChoices((current) => current.some((item) => item.toLocaleLowerCase() === name.toLocaleLowerCase()) ? current : [...current, known ?? name]);
    setNewStore('');
    setError('');
  };
  const saveGoal = () => {
    const target = Number(goalTarget);
    if (!goalName.trim()) { setError('Name your goal, or skip this step.'); return; }
    if (!Number.isFinite(target) || target < 1) { setError('Enter a target of at least $1.'); return; }
    onSaveGoal({ name: goalName.trim(), emoji: goalEmoji, targetAmount: Math.round(target) });
    onFinish();
  };

  return <BodyPortal><div className="fit-visible z-50 flex flex-col overflow-y-auto bg-[#FFF8EE] px-5 pb-[max(24px,env(safe-area-inset-bottom))] pt-[max(20px,env(safe-area-inset-top))]" data-testid="screen-household-setup-steps">
    <div className="mx-auto flex w-full max-w-[440px] flex-1 flex-col">
      <div className="flex items-center justify-between">
        <div className="flex gap-1.5" aria-label={`Step ${index + 1} of 3`}>{steps.map((item, i) => <span key={item} className={`h-1.5 rounded-full transition-all ${i <= index ? 'w-8 bg-sunset-coral' : 'w-4 bg-sunset-sun/60'}`}/>)}</div>
        <button type="button" onClick={onFinish} className="min-h-10 px-2 text-xs font-bold text-sunset-ocean" data-testid="button-setup-skip-all">Skip for now</button>
      </div>

      {step === 'invite' && <section className="mt-10 flex flex-1 flex-col">
        <span className="grid h-16 w-16 place-items-center rounded-[22px] bg-sunset-salmon/25 text-sunset-coral"><Heart size={28}/></span>
        <h1 className="serif mt-6 text-[36px] leading-[1.05] tracking-[-.03em] text-sunset-denim">Bring your partner in.</h1>
        <p className="mt-3 text-sm leading-relaxed text-sunset-ocean">Swiping works best with two. We’ll email them a private link so they can join {householdName} with their own account.</p>
        {!inviteUrl && <form onSubmit={(event) => { event.preventDefault(); if (emailLooksRight) onCreateInvite(inviteEmail.trim()); }} className="mt-6" data-testid="form-setup-invite-email">
          <label className="block"><span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[.12em] text-muted-foreground">Their email</span>
            <input type="email" inputMode="email" autoComplete="off" value={inviteEmail} onChange={(event) => setInviteEmail(event.target.value)} placeholder="partner@example.com" className="field" data-testid="input-setup-invite-email"/></label>
          <button type="submit" disabled={invitePending || !emailLooksRight} className="mt-3 flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60" data-testid="button-setup-email-invite">{invitePending ? <LoaderCircle className="animate-spin" size={16}/> : <Mail size={16}/>} Email the invite</button>
        </form>}
        {inviteNotice && <p role="status" className="mt-4 text-xs font-semibold text-sunset-denim" data-testid="text-setup-invite-notice">{inviteNotice}</p>}
        {inviteUrl ? <div className="mt-6 rounded-[20px] border border-sunset-sun bg-white/80 p-4">
          <p className="break-all text-[11px] text-sunset-ocean" data-testid="text-setup-invite-link">{inviteUrl}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => { void copy(); }} className="flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-border text-xs font-bold text-sunset-denim"><Copy size={14}/>{copied ? 'Copied' : 'Copy link'}</button>
            <button type="button" onClick={() => { void shareInvite(); }} className="min-h-11 rounded-full bg-primary text-xs font-bold text-primary-foreground">Send it</button>
          </div>
          <p className="mt-2 text-[10px] text-sunset-ocean">Single-use and expires in seven days.</p>
        </div> : <button type="button" onClick={() => onCreateInvite()} disabled={invitePending} className="mt-3 flex min-h-12 items-center justify-center gap-2 rounded-full border border-border bg-card text-sm font-bold text-sunset-denim disabled:opacity-60" data-testid="button-setup-create-invite"><Sparkles size={16}/> Or make a link to send yourself</button>}
        {inviteError && <p role="alert" className="mt-3 text-xs font-semibold text-destructive">{inviteError}</p>}
        <button type="button" onClick={() => setStep('store')} className="mt-auto flex min-h-12 items-center justify-center gap-2 rounded-full border border-border bg-card text-sm font-bold text-sunset-denim" data-testid="button-setup-next-store">{inviteUrl ? 'Next' : 'I’ll do this later'} <ArrowRight size={16}/></button>
      </section>}

      {step === 'store' && <section className="mt-10 flex flex-1 flex-col">
        <span className="grid h-16 w-16 place-items-center rounded-[22px] bg-sunset-sun/45 text-sunset-denim"><ShoppingBasket size={28}/></span>
        <h1 className="serif mt-6 text-[36px] leading-[1.05] tracking-[-.03em] text-sunset-denim">Where do you shop?</h1>
        <p className="mt-3 text-sm leading-relaxed text-sunset-ocean">Pick every store you use. Your grocery list sorts itself by store, and estimates follow each one. Your budget stays inside your household.</p>
        <div className="mt-6 flex flex-wrap gap-2" role="group" aria-label="Stores you shop at">
          {[...STORE_CHOICES, ...extraStores].map((item) => {
            const order = storeChoices.findIndex((choice) => choice.toLocaleLowerCase() === item.toLocaleLowerCase());
            const on = order >= 0;
            return <button type="button" key={item} role="checkbox" aria-checked={on} onClick={() => toggleStore(item)} className={`inline-flex min-h-10 items-center gap-1.5 rounded-full border px-3.5 text-xs font-bold ${on ? 'border-sunset-coral bg-sunset-salmon/20 text-sunset-denim' : 'border-border bg-card text-sunset-ocean'}`} data-testid={`button-setup-store-${item.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`}>{on && <Check size={13} aria-hidden="true"/>}{item}</button>;
          })}
        </div>
        <form className="mt-3 flex gap-2" onSubmit={(event) => { event.preventDefault(); addStore(); }}>
          <input value={newStore} onChange={(event) => setNewStore(event.target.value)} maxLength={40} placeholder="Another store, e.g. H-E-B" aria-label="Add another store" className="field min-w-0 flex-1" data-testid="input-setup-new-store"/>
          <button type="submit" disabled={!newStore.trim()} aria-label="Add this store" className="grid h-[42px] w-[42px] shrink-0 place-items-center self-center rounded-full border border-border bg-card text-sunset-denim disabled:opacity-45" data-testid="button-setup-add-store"><Plus size={16}/></button>
        </form>
        {storeChoices.length > 0 && <p className="mt-2 text-[11px] text-sunset-ocean" data-testid="text-setup-usual-store">Usual stop: <span className="font-bold text-sunset-denim">{storeChoices[0]}</span>{storeChoices.length > 1 ? ` · plus ${storeChoices.length - 1} more` : ''}</p>}
        <label className="mt-6 block"><span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[.12em] text-muted-foreground">Weekly grocery budget</span>
          <input type="number" inputMode="decimal" min="0" value={budget} onChange={(event) => setBudget(event.target.value)} className="field" data-testid="input-setup-budget"/></label>
        {error && <p role="alert" className="mt-3 text-xs font-semibold text-destructive">{error}</p>}
        <button type="button" onClick={savePrefs} className="mt-auto flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-primary-foreground" data-testid="button-setup-save-store">Save and continue <ArrowRight size={16}/></button>
      </section>}

      {step === 'goal' && <section className="mt-10 flex flex-1 flex-col">
        <p className="text-[10px] font-extrabold uppercase tracking-[.16em] text-sunset-coral">Optional</p>
        <h1 className="serif mt-2 text-[36px] leading-[1.05] tracking-[-.03em] text-sunset-denim">What are you saving for?</h1>
        <p className="mt-3 text-sm leading-relaxed text-sunset-ocean">Give your grocery savings somewhere to go. We’ll show progress on your home screen.</p>
        <div className="mt-6 flex flex-wrap gap-2" role="radiogroup" aria-label="Goal emoji">{GOAL_EMOJI.map((emoji) => <button type="button" key={emoji} role="radio" aria-checked={goalEmoji === emoji} onClick={() => setGoalEmoji(emoji)} className={`grid h-12 w-12 place-items-center rounded-2xl border text-[22px] ${goalEmoji === emoji ? 'border-sunset-coral bg-sunset-salmon/20' : 'border-border bg-card'}`}>{emoji}</button>)}</div>
        <input value={goalName} onChange={(event) => setGoalName(event.target.value)} placeholder="e.g. A weekend at the lake" className="field mt-4" maxLength={60} data-testid="input-setup-goal-name"/>
        <input type="number" inputMode="decimal" min="1" value={goalTarget} onChange={(event) => setGoalTarget(event.target.value)} placeholder="Target, e.g. 300" className="field mt-3" data-testid="input-setup-goal-target"/>
        <p className="mt-3 text-[11px] leading-relaxed text-sunset-ocean">No bank is connected and nothing is transferred. This just tracks what your kitchen saved.</p>
        {error && <p role="alert" className="mt-3 text-xs font-semibold text-destructive">{error}</p>}
        <div className="mt-auto grid grid-cols-2 gap-2 pt-6">
          <button type="button" onClick={onFinish} className="min-h-12 rounded-full border border-border bg-card text-sm font-bold text-sunset-ocean" data-testid="button-setup-skip-goal">Skip</button>
          <button type="button" onClick={saveGoal} className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-primary-foreground" data-testid="button-setup-save-goal"><Check size={16}/> Set goal</button>
        </div>
      </section>}
    </div>
  </div></BodyPortal>;
}

export default HouseholdSetupSteps;
