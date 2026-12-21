'use client';

import { useState } from 'react';
import { AlertTriangle, DoorOpen } from 'lucide-react';
import { useLeaveHousehold } from '@/lib/api/client';
import type { HouseholdSummary } from '@/lib/api/client';
import { forgetHouseholdOnDevice } from '@/lib/device-data';
import { revealOnMount } from '@/lib/viewport';

/**
 * Leave the current household (Account page), or leave it to accept an invite
 * from another one. Afterwards the app reopens: on household setup, or in the
 * household that sent the invite.
 */
export function LeaveHousehold({ household, userId, inviteCode, onCancel }: {
  household: HouseholdSummary;
  userId: string;
  /** Set when leaving to join the household that sent this invite. */
  inviteCode?: string;
  onCancel?: () => void;
}) {
  const [confirming, setConfirming] = useState(Boolean(inviteCode));
  const [error, setError] = useState('');
  const leave = useLeaveHousehold();
  const shared = household.memberCount > 1;
  const others = household.memberCount - 1;

  const confirm = () => {
    setError('');
    // With an invite, the server checks it and joins in the same step, so a bad invite changes nothing.
    leave.mutate({ data: inviteCode ? { inviteCode } : {} }, {
      onSuccess: () => {
        forgetHouseholdOnDevice(userId);
        try { sessionStorage.removeItem('pantry-pal-v1:pending-invite'); } catch { /* nothing pending */ }
        window.location.href = '/';
      },
      onError: (failure) => {
        const message = (failure as { data?: { error?: unknown } } | null)?.data?.error;
        setError(typeof message === 'string' && inviteCode ? `${message} You’re still in ${household.name}.` : 'We couldn’t leave just now. Nothing changed; please try again.');
      },
    });
  };
  const cancel = () => { setConfirming(false); setError(''); onCancel?.(); };

  if (!confirming) {
    return <button onClick={() => setConfirming(true)} className="inline-flex min-h-11 items-center justify-center gap-2 rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground hover:bg-sunset-sun-soft" data-testid="button-leave-household"><DoorOpen size={16}/>Leave {household.name}</button>;
  }
  return <div ref={inviteCode ? undefined : revealOnMount} className={`rounded-2xl border p-4 ${shared ? 'border-border bg-sunset-sun-soft' : 'border-destructive/30 bg-destructive/10'}`} role="alertdialog" aria-labelledby="leave-household-title" data-testid="panel-leave-household-confirm">
    <p id="leave-household-title" className={`flex items-center gap-2 text-sm font-bold ${shared ? 'text-foreground' : 'text-destructive'}`}>{!shared && <AlertTriangle size={16}/>}{shared ? `Leave ${household.name}?` : `${household.name} will be deleted.`}</p>
    <p className="mt-2 text-[12px] leading-relaxed text-foreground">{shared
      ? `The kitchen stays with the ${others === 1 ? 'other member' : `other ${others} members`}: pantry, meals, lists and spending. You can come back with a new invite.`
      : `You’re the only one here, so leaving deletes the whole kitchen: pantry, meals, lists, spending and saved receipts.`}
      {inviteCode ? ' Then you’ll join the household that invited you.' : ' Then you can start a new kitchen or join one with an invite.'}</p>
    <div className="mt-4 flex flex-wrap gap-2">
      <button onClick={confirm} disabled={leave.isPending} className={`inline-flex min-h-11 items-center justify-center gap-2 rounded-full px-5 text-sm font-semibold disabled:opacity-60 ${shared ? 'bg-primary text-primary-foreground' : 'bg-destructive text-destructive-foreground'}`} data-testid="button-leave-household-confirm">{leave.isPending ? 'Leaving…' : inviteCode ? 'Leave and join' : shared ? `Leave ${household.name}` : 'Delete and leave'}</button>
      <button onClick={cancel} disabled={leave.isPending} className="inline-flex min-h-11 items-center justify-center rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground" data-testid="button-leave-household-cancel">Stay in {household.name}</button>
    </div>
    {error && <p role="alert" className="mt-3 text-[12px] font-semibold text-destructive" data-testid="status-leave-household-error">{error}</p>}
  </div>;
}

export default LeaveHousehold;
