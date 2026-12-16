'use client';

import { useState } from 'react';
import { Check, Pencil, Plus, Trash2 } from 'lucide-react';
import { BottomSheet } from '@/components/bottom-sheet';
import type { SavingsGoal, SavingsGoalProgress } from '@/lib/savings-goals';

export const MAX_SAVINGS_GOALS = 3;
const EMOJI_SUGGESTIONS = ['✈️', '🏖️', '🎄', '🚗', '🏡', '🎓', '💍', '🐶', '🛋️', '🎸'];

const money = (amount: number) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(amount);

type Draft = { id?: string; name: string; emoji: string; target: string; includeTargetOnRecap: boolean };
const emptyDraft: Draft = { name: '', emoji: '✈️', target: '', includeTargetOnRecap: false };

export function SavingsGoalsPanel({ goals, progressFor, onChange }: {
  goals: SavingsGoal[];
  progressFor: (goal: SavingsGoal) => SavingsGoalProgress;
  onChange: (goals: SavingsGoal[]) => void;
}) {
  const [open, setOpen] = useState(false);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const active = goals.find((goal) => goal.isActive) ?? null;
  const progress = active ? progressFor(active) : null;

  const startNew = () => { setError(''); setDraft({ ...emptyDraft }); setOpen(true); };
  const startEdit = (goal: SavingsGoal) => {
    setError('');
    setDraft({ id: goal.id, name: goal.name, emoji: goal.emoji ?? '✨', target: String(goal.targetAmount), includeTargetOnRecap: goal.includeTargetOnRecap === true });
    setOpen(true);
  };
  const saveDraft = () => {
    if (!draft) return;
    const target = Number(draft.target);
    if (!draft.name.trim()) { setError('Give your goal a name.'); return; }
    if (!Number.isFinite(target) || target < 1) { setError('Enter a target of at least $1.'); return; }
    if (draft.id) {
      onChange(goals.map((goal) => goal.id === draft.id ? { ...goal, name: draft.name.trim(), emoji: draft.emoji, targetAmount: Math.round(target), includeTargetOnRecap: draft.includeTargetOnRecap } : goal));
    } else {
      if (goals.length >= MAX_SAVINGS_GOALS) { setError(`You can keep up to ${MAX_SAVINGS_GOALS} goals. Remove one to add another.`); return; }
      const goal: SavingsGoal = {
        id: crypto.randomUUID(), name: draft.name.trim(), emoji: draft.emoji, targetAmount: Math.round(target),
        createdAt: new Date().toISOString(), isActive: !goals.some((item) => item.isActive), includeTargetOnRecap: draft.includeTargetOnRecap,
      };
      onChange([...goals, goal]);
    }
    setDraft(null);
  };
  const makeActive = (id: string) => onChange(goals.map((goal) => ({ ...goal, isActive: goal.id === id })));
  const remove = (id: string) => {
    const remaining = goals.filter((goal) => goal.id !== id);
    if (remaining.length && !remaining.some((goal) => goal.isActive)) remaining[0] = { ...remaining[0], isActive: true };
    onChange(remaining);
  };

  return <>
    {active && progress ? <button type="button" onClick={() => { setDraft(null); setOpen(true); }} className="mb-6 block w-full rounded-[22px] border border-sunset-sun/70 bg-white/80 p-4 text-left transition hover:-translate-y-0.5" data-testid="card-active-goal">
      <div className="flex items-center gap-3">
        <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-sunset-sun/45 text-[22px]" aria-hidden="true">{active.emoji ?? '✨'}</span>
        <div className="min-w-0 flex-1">
          <p className="text-[10px] font-extrabold uppercase tracking-[.15em] text-sunset-ocean">Saving for</p>
          <p className="truncate text-[15px] font-extrabold text-sunset-denim" data-testid="text-active-goal-name">{active.name}</p>
        </div>
        <p className="text-right text-[12px] font-bold text-sunset-denim" data-testid="text-active-goal-progress">{money(progress.saved)} <span className="font-semibold text-sunset-ocean">of {money(progress.target)}</span></p>
      </div>
      <div className="mt-3 h-2.5 overflow-hidden rounded-full bg-sunset-sun/35" role="progressbar" aria-label={`${active.name} progress`} aria-valuemin={0} aria-valuemax={100} aria-valuenow={progress.percent}>
        <div className="h-full rounded-full bg-gradient-to-r from-sunset-salmon to-sunset-coral transition-[width] duration-500" style={{ width: `${progress.percent}%` }}/>
      </div>
      <p className="mt-2 text-[10px] text-sunset-ocean">{progress.reached ? 'You did it. Time to enjoy it.' : `${progress.percent}% there · counting kitchen savings since you set this goal.`}</p>
    </button> : <button type="button" onClick={startNew} className="mb-6 flex w-full items-center gap-3 rounded-[22px] border border-dashed border-sunset-salmon/60 bg-sunset-salmon/10 p-4 text-left transition hover:-translate-y-0.5" data-testid="button-start-goal">
      <span className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl bg-white/80 text-sunset-coral"><Plus size={20}/></span>
      <span><span className="block text-[14px] font-extrabold text-sunset-denim">What are you saving for?</span><span className="mt-0.5 block text-[11px] text-sunset-ocean">Point your grocery savings at something you’re looking forward to.</span></span>
    </button>}

    {open && <BottomSheet title={draft ? (draft.id ? 'Edit your goal' : 'A new saving goal') : 'Your saving goals'} onClose={() => { setOpen(false); setDraft(null); }}>
      {draft ? <div className="space-y-4" data-testid="form-savings-goal">
        <label className="block"><span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[.12em] text-muted-foreground">What’s it for?</span>
          <input autoFocus value={draft.name} onChange={(event) => setDraft({ ...draft, name: event.target.value })} placeholder="e.g. Lake trip in June" className="field" maxLength={60} data-testid="input-goal-name"/></label>
        <div><span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[.12em] text-muted-foreground">Pick an emoji</span>
          <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Goal emoji">
            {EMOJI_SUGGESTIONS.map((emoji) => <button type="button" key={emoji} role="radio" aria-checked={draft.emoji === emoji} onClick={() => setDraft({ ...draft, emoji })} className={`grid h-11 w-11 place-items-center rounded-2xl border text-[20px] ${draft.emoji === emoji ? 'border-sunset-coral bg-sunset-salmon/20' : 'border-border bg-card'}`}>{emoji}</button>)}
          </div></div>
        <label className="block"><span className="mb-1.5 block text-[11px] font-bold uppercase tracking-[.12em] text-muted-foreground">Target amount</span>
          <input type="number" inputMode="decimal" min="1" step="1" value={draft.target} onChange={(event) => setDraft({ ...draft, target: event.target.value })} placeholder="400" className="field" data-testid="input-goal-target"/></label>
        <label className="flex items-start gap-3 rounded-2xl bg-sunset-sun/20 p-3 text-[12px] text-sunset-denim">
          <input type="checkbox" checked={draft.includeTargetOnRecap} onChange={(event) => setDraft({ ...draft, includeTargetOnRecap: event.target.checked })} className="mt-0.5 h-4 w-4 accent-[#D87163]" data-testid="checkbox-goal-recap-target"/>
          <span>Show the dollar target on shared recap cards. <span className="text-sunset-ocean">Otherwise recaps only show a percentage.</span></span>
        </label>
        <p className="text-[11px] leading-relaxed text-sunset-ocean">Cartucopia doesn’t connect to a bank and never moves money. This goal tracks what your kitchen choices saved, so you can set that money aside yourself.</p>
        {error && <p role="alert" className="text-[11px] font-semibold text-destructive">{error}</p>}
        <div className="flex gap-2">
          <button type="button" onClick={() => { setDraft(null); if (!goals.length) setOpen(false); }} className="flex-1 rounded-full border border-border py-3 text-sm font-semibold text-muted-foreground">Back</button>
          <button type="button" onClick={saveDraft} className="flex-1 rounded-full bg-primary py-3 text-sm font-semibold text-primary-foreground" data-testid="button-save-goal">Save goal</button>
        </div>
      </div> : <div className="space-y-3" data-testid="list-savings-goals">
        {goals.map((goal) => {
          const goalProgress = progressFor(goal);
          return <div key={goal.id} className={`rounded-[20px] border p-3.5 ${goal.isActive ? 'border-sunset-coral bg-sunset-salmon/10' : 'border-border bg-card'}`} data-testid={`row-goal-${goal.id}`}>
            <div className="flex items-center gap-3">
              <span className="text-[22px]" aria-hidden="true">{goal.emoji ?? '✨'}</span>
              <div className="min-w-0 flex-1"><p className="truncate text-sm font-extrabold text-sunset-denim">{goal.name}</p><p className="text-[11px] text-sunset-ocean">{goalProgress.percent}% · {money(goalProgress.saved)} of {money(goal.targetAmount)}</p></div>
              <button type="button" onClick={() => startEdit(goal)} aria-label={`Edit ${goal.name}`} className="grid h-10 w-10 place-items-center rounded-full bg-muted text-muted-foreground"><Pencil size={15}/></button>
              <button type="button" onClick={() => remove(goal.id)} aria-label={`Remove ${goal.name}`} className="grid h-10 w-10 place-items-center rounded-full bg-muted text-muted-foreground"><Trash2 size={15}/></button>
            </div>
            {goal.isActive ? <p className="mt-2 inline-flex items-center gap-1 text-[11px] font-bold text-sunset-coral"><Check size={13}/> Showing on your home screen</p>
              : <button type="button" onClick={() => makeActive(goal.id)} className="mt-2 text-[11px] font-bold text-sunset-ocean underline underline-offset-2" data-testid={`button-activate-goal-${goal.id}`}>Make this the active goal</button>}
          </div>;
        })}
        {goals.length < MAX_SAVINGS_GOALS ? <button type="button" onClick={startNew} className="flex w-full items-center justify-center gap-2 rounded-full border border-dashed border-sunset-salmon/60 py-3 text-sm font-semibold text-sunset-denim" data-testid="button-add-goal"><Plus size={16}/> Add a goal</button>
          : <p className="text-center text-[11px] text-sunset-ocean">That’s three goals, the most you can keep at once.</p>}
        <p className="pt-1 text-[11px] leading-relaxed text-sunset-ocean">Both of you can edit these. No bank is connected and nothing is transferred.</p>
      </div>}
    </BottomSheet>}
  </>;
}

export default SavingsGoalsPanel;
