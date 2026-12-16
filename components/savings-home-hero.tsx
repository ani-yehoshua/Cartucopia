'use client';

import { useId } from 'react';
import { ArrowDownRight, ArrowUpRight, CircleDollarSign, Sparkles } from 'lucide-react';
import type { SavingsBreakdown, SavingsPeriod } from '@/lib/food-history';

const periods: { value: SavingsPeriod; label: string }[] = [
  { value: 'week', label: 'This week' },
  { value: 'month', label: 'This month' },
  { value: 'all-time', label: 'All time' },
];

const money = (amount: number) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(amount);

export function SavingsHomeHero({
  summary,
  period,
  onPeriodChange,
  demoAmount,
  isDemo = false,
}: {
  summary: SavingsBreakdown;
  period: SavingsPeriod;
  onPeriodChange: (period: SavingsPeriod) => void;
  demoAmount?: number;
  isDemo?: boolean;
}) {
  const groupId = useId();
  const estimated = summary.estimatedAmount > 0;

  return (
    <section
      aria-labelledby="savings-home-title"
      className="relative isolate overflow-hidden rounded-[30px] border border-sunset-sun/70 bg-sunset-cream px-5 py-6 shadow-[0_18px_50px_rgba(30,47,79,.09)] sm:px-8 sm:py-8"
      data-testid="hero-household-savings"
    >
      <div className="pointer-events-none absolute -right-12 -top-24 -z-10 h-64 w-64 rounded-full border-[32px] border-sunset-sun/35" aria-hidden="true" />
      <div className="pointer-events-none absolute bottom-[-90px] right-[18%] -z-10 h-48 w-48 rounded-full bg-sunset-salmon/15" aria-hidden="true" />
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start sm:justify-between">
        <div className="min-w-0">
          <div className="inline-flex items-center gap-2 rounded-full bg-sunset-sun/35 px-3 py-1.5 text-[10px] font-extrabold uppercase tracking-[.15em] text-sunset-denim">
            <CircleDollarSign size={14} aria-hidden="true" />
            Household savings
          </div>
          <h1 id="savings-home-title" className="serif mt-4 text-[42px] leading-[.98] tracking-[-.055em] text-sunset-denim sm:text-[58px]" data-testid="text-savings-total">
            {isDemo ? `Demo week · ${money(summary.totalSaved)}` : `You’ve saved ${money(summary.totalSaved)}`}
          </h1>
          <p className="mt-3 max-w-[540px] text-[13px] leading-relaxed text-sunset-ocean">
            Money Cartucopia has tracked from budget room, cheaper swaps, and food used in time. It stays in your account; nothing moves anywhere.
          </p>
          {estimated && <p className="mt-2 text-[10px] font-semibold text-sunset-ocean" data-testid="note-savings-estimated">
            Includes about {money(summary.estimatedAmount)} in estimates.
          </p>}
        </div>
        <div className="w-full shrink-0 sm:w-auto">
          <div className="inline-flex w-full rounded-full border border-sunset-sun/75 bg-white/75 p-1 sm:w-auto" role="group" aria-label="Savings time period">
            {periods.map((item) => (
              <button
                key={item.value}
                type="button"
                aria-pressed={period === item.value}
                aria-controls={groupId}
                onClick={() => onPeriodChange(item.value)}
                className={`min-h-10 flex-1 rounded-full px-3 text-[11px] font-bold transition sm:flex-none ${period === item.value ? 'bg-sunset-denim text-white shadow-sm' : 'text-sunset-ocean hover:bg-sunset-sun/30'}`}
                data-testid={`button-savings-period-${item.value}`}
              >
                {item.label}
              </button>
            ))}
          </div>
          <div className="mt-3 flex items-center justify-between gap-4 rounded-[18px] border border-sunset-coral/25 bg-white/70 px-4 py-3 sm:min-w-[220px]" id={groupId}>
            <div>
              <p className="text-[9px] font-bold uppercase tracking-[.13em] text-sunset-ocean">Food waste logged</p>
              <p className="serif mt-0.5 text-[25px] leading-none text-sunset-denim" data-testid="text-savings-wasted">{money(summary.wastedCost)}</p>
            </div>
            <span className="grid h-9 w-9 place-items-center rounded-full bg-sunset-coral/15 text-sunset-coral" aria-hidden="true">
              <ArrowDownRight size={17} />
            </span>
          </div>
          {summary.totalSaved > 0 && <p className="mt-2 flex items-center justify-end gap-1 text-[10px] font-semibold text-sunset-ocean" data-testid="text-savings-positive-note">
            <ArrowUpRight size={12} /> Small wins, adding up
          </p>}
          {demoAmount !== undefined && demoAmount > 0 && <p className="mt-3 inline-flex items-center gap-1.5 rounded-full bg-sunset-salmon/15 px-3 py-1.5 text-[10px] font-bold text-sunset-denim" data-testid="badge-demo-savings">
            <Sparkles size={12} aria-hidden="true" /> Demo preview · {money(demoAmount)}
          </p>}
        </div>
      </div>
      <div className="mt-5 grid grid-cols-3 gap-2 border-t border-sunset-sun/50 pt-4" aria-label="Savings sources">
        <div className="rounded-[15px] bg-white/55 px-3 py-2.5">
          <p className="text-[9px] font-bold uppercase tracking-wide text-sunset-ocean">Under budget</p>
          <p className="mt-1 text-sm font-extrabold text-sunset-denim" data-testid="text-savings-under-budget">{money(summary.underBudgetSaved)}</p>
        </div>
        <div className="rounded-[15px] bg-white/55 px-3 py-2.5">
          <p className="text-[9px] font-bold uppercase tracking-wide text-sunset-ocean">Cheaper swaps</p>
          <p className="mt-1 text-sm font-extrabold text-sunset-denim" data-testid="text-savings-swaps">{money(summary.cheaperSwapSaved)}</p>
        </div>
        <div className="rounded-[15px] bg-white/55 px-3 py-2.5">
          <p className="text-[9px] font-bold uppercase tracking-wide text-sunset-ocean">Food rescued</p>
          <p className="mt-1 text-sm font-extrabold text-sunset-denim" data-testid="text-savings-rescued">{money(summary.rescuedFoodValue)}</p>
        </div>
      </div>
    </section>
  );
}
