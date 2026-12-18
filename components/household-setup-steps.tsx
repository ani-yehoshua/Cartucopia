'use client';

import { useState } from 'react';
import { useScrollLock } from '@/lib/viewport';
import { BodyPortal } from '@/components/body-portal';
import { ArrowRight, Check, Copy, Heart, LoaderCircle, ShoppingBasket, Sparkles } from 'lucide-react';

export const SETUP_STORES = ['Trader Joe’s', 'Whole Foods Market', 'Safeway', 'Target', 'Walmart', 'Kroger', 'Aldi', 'Costco', 'Local market', 'Other'];
const GOAL_EMOJI = ['✈️', '🏖️', '🎄', '🚗', '🏡', '🐶'];

type Step = 'invite' | 'store' | 'goal';

export function HouseholdSetupSteps({
  householdName, memberCount, inviteUrl, invitePending, inviteError, onCreateInvite,
  store, weeklyBudget, onSavePrefs, onSaveGoal, onFinish,
}: {
  householdName: string;
  memberCount: number;
  inviteUrl: string;
  invitePending: boolean;
  inviteError: string;
  onCreateInvite: () => void;
  store: string;
  weeklyBudget: number;
  onSavePrefs: (prefs: { store: string; weeklyBudget: number }) => void;
  onSaveGoal: (goal: { name: string; emoji: string; targetAmount: number }) => void;
  onFinish: () => void;
}) {
  const [step, setStep] = useState<Step>(memberCount > 1 ? 'store' : 'invite');
  const [copied, setCopied] = useState(false);
  const [storeChoice, setStoreChoice] = useState(store);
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
    if (!Number.isFinite(amount) || amount < 0) { setError('Enter a weekly budget, even a rough one.'); return; }
    setError('');
    onSavePrefs({ store: storeChoice, weeklyBudget: Math.round(amount) });
    setStep('goal');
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
        <p className="mt-3 text-sm leading-relaxed text-sunset-ocean">Swiping works best with two. Send a private link so they can join {householdName} with their own account.</p>
        {inviteUrl ? <div className="mt-6 rounded-[20px] border border-sunset-sun bg-white/80 p-4">
          <p className="break-all text-[11px] text-sunset-ocean" data-testid="text-setup-invite-link">{inviteUrl}</p>
          <div className="mt-3 grid grid-cols-2 gap-2">
            <button type="button" onClick={() => { void copy(); }} className="flex min-h-11 items-center justify-center gap-1.5 rounded-full border border-border text-xs font-bold text-sunset-denim"><Copy size={14}/>{copied ? 'Copied' : 'Copy link'}</button>
            <button type="button" onClick={() => { void shareInvite(); }} className="min-h-11 rounded-full bg-primary text-xs font-bold text-primary-foreground">Send it</button>
          </div>
          <p className="mt-2 text-[10px] text-sunset-ocean">Single-use and expires in seven days.</p>
        </div> : <button type="button" onClick={onCreateInvite} disabled={invitePending} className="mt-6 flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary text-sm font-bold text-primary-foreground disabled:opacity-60" data-testid="button-setup-create-invite">{invitePending ? <LoaderCircle className="animate-spin" size={16}/> : <Sparkles size={16}/>} Make an invite link</button>}
        {inviteError && <p role="alert" className="mt-3 text-xs font-semibold text-destructive">{inviteError}</p>}
        <button type="button" onClick={() => setStep('store')} className="mt-auto flex min-h-12 items-center justify-center gap-2 rounded-full border border-border bg-card text-sm font-bold text-sunset-denim" data-testid="button-setup-next-store">{inviteUrl ? 'Next' : 'I’ll do this later'} <ArrowRight size={16}/></button>
      </section>}

      {step === 'store' && <section className="mt-10 flex flex-1 flex-col">
        <span className="grid h-16 w-16 place-items-center rounded-[22px] bg-sunset-sun/45 text-sunset-denim"><ShoppingBasket size={28}/></span>
        <h1 className="serif mt-6 text-[36px] leading-[1.05] tracking-[-.03em] text-sunset-denim">Where do you shop?</h1>
        <p className="mt-3 text-sm leading-relaxed text-sunset-ocean">We use this for rough price estimates. Your budget stays inside your household.</p>
        <div className="mt-6 flex flex-wrap gap-2" role="radiogroup" aria-label="Usual store">
          {SETUP_STORES.map((item) => <button type="button" key={item} role="radio" aria-checked={storeChoice === item} onClick={() => setStoreChoice(item)} className={`min-h-10 rounded-full border px-3.5 text-xs font-bold ${storeChoice === item ? 'border-sunset-coral bg-sunset-salmon/20 text-sunset-denim' : 'border-border bg-card text-sunset-ocean'}`}>{item}</button>)}
        </div>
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
