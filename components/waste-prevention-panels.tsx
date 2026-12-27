'use client';

import type { MealSuggestion } from '@/lib/api/client';
import { ArrowRight, CalendarPlus, Check, CircleDollarSign, Clock3, Leaf, PackageCheck, Sparkles, Utensils } from 'lucide-react';
import type { WasteStats } from '@/lib/food-history';
import type { GroceryNeed } from '@/lib/grocery-planning';

type PantryFirstItem = {
  id: string;
  name: string;
  category: string;
  quantity: string;
  isHalfUsed?: boolean;
  isLeftover?: boolean;
};

type PantryFirstPanelProps = {
  items: PantryFirstItem[];
  plannedDinnerCount: number;
  suggestions: MealSuggestion[];
  pending: boolean;
  error: string | null;
  onSuggest: () => void;
  onPlanSuggestion?: (suggestion: MealSuggestion) => void;
};

const money = (amount: number) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD' }).format(amount);

export function PantryFirstPanel({
  items,
  plannedDinnerCount,
  suggestions,
  pending,
  error,
  onSuggest,
  onPlanSuggestion,
}: PantryFirstPanelProps) {
  const focusItems = items.filter((item) => item.isLeftover || item.isHalfUsed).slice(0, 4);
  const highlighted = focusItems.length ? focusItems : items.slice(0, 4);

  return (
    <section
      aria-labelledby="pantry-first-title"
      data-testid="panel-pantry-first"
      className="overflow-hidden rounded-[26px] border border-secondary bg-warning-soft p-5 sm:p-6"
    >
      <div className="flex flex-col gap-5 sm:flex-row sm:items-start">
        <div className="min-w-0 flex-1">
          <div className="mb-2 flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.17em] text-success">
            <Sparkles size={14} aria-hidden="true" /> Start with what’s here
          </div>
          <h2 id="pantry-first-title" className="serif text-[25px] leading-tight text-foreground sm:text-[28px]">
            Your pantry has dinner potential.
          </h2>
          <p className="mt-2 max-w-xl text-sm leading-relaxed text-muted-foreground">
            {plannedDinnerCount > 0
              ? `${items.length} pantry ${items.length === 1 ? 'item is' : 'items are'} ready to inspire ${plannedDinnerCount} planned ${plannedDinnerCount === 1 ? 'dinner' : 'dinners'}.`
              : 'A quick look at your pantry can make the next meal plan feel easier.'}
          </p>

          <p className="mt-4 rounded-xl bg-card/65 px-3 py-2 text-[11px] font-semibold text-muted-foreground" data-testid="display-pantry-coverage">
            {items.length} food {items.length === 1 ? 'item' : 'items'} in the pantry · {plannedDinnerCount} planned {plannedDinnerCount === 1 ? 'dinner' : 'dinners'} this week
          </p>

          <button
            type="button"
            onClick={onSuggest}
            disabled={pending || items.length === 0}
            data-testid="button-suggest-pantry-meals"
            className="bouncy mt-5 inline-flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-5 py-2.5 text-sm font-bold text-primary-foreground shadow-[0_5px_12px_rgba(101,72,133,.14)] transition hover:bg-secondary disabled:cursor-not-allowed disabled:opacity-55"
          >
            {pending ? (
              <>
                <span className="h-4 w-4 animate-pulse rounded-full bg-secondary" aria-hidden="true" />
                Finding a good fit…
              </>
            ) : (
              <>Suggest pantry meals <ArrowRight size={16} aria-hidden="true" /></>
            )}
          </button>
        </div>

          <div className="w-full rounded-[21px] border border-border bg-card/65 p-4 sm:max-w-[265px]">
          <div className="mb-3 flex items-center gap-2 text-xs font-bold text-foreground">
            <Leaf size={16} className="text-success" aria-hidden="true" />
            {focusItems.length ? 'Worth using up' : 'In your kitchen'}
          </div>
          {highlighted.length ? (
            <ul className="space-y-2" data-testid="list-pantry-first-items">
              {highlighted.map((item) => (
                <li
                  key={item.id}
                  data-testid={`item-pantry-focus-${item.id}`}
                  className="flex min-w-0 items-center justify-between gap-3 rounded-xl bg-background px-3 py-2"
                >
                  <span className="min-w-0 [overflow-wrap:anywhere] text-xs font-semibold text-foreground">{item.name}</span>
                  <span className="shrink-0 text-[10px] text-muted-foreground">{item.quantity}</span>
                </li>
              ))}
            </ul>
          ) : (
            <p data-testid="empty-pantry-first-items" className="rounded-xl bg-background px-3 py-3 text-xs leading-relaxed text-muted-foreground">
              Add a few pantry items to find a meal that makes the most of them.
            </p>
          )}
        </div>
      </div>

      {error && (
        <p role="alert" data-testid="status-pantry-suggestions-error" className="mt-4 rounded-xl border border-destructive/30 bg-error-soft px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}

      {pending && (
        <div role="status" aria-live="polite" data-testid="status-pantry-suggestions-loading" className="mt-5 grid gap-3 sm:grid-cols-2">
          {[0, 1].map((slot) => (
            <div key={slot} className="animate-pulse rounded-2xl bg-card/75 p-4">
              <div className="h-4 w-2/3 rounded-full bg-muted" />
              <div className="mt-3 h-3 w-full rounded-full bg-muted" />
              <div className="mt-2 h-3 w-3/4 rounded-full bg-muted" />
            </div>
          ))}
        </div>
      )}

      {!pending && suggestions.length > 0 && (
        <div className="mt-5 grid gap-3 sm:grid-cols-2" data-testid="list-pantry-meal-suggestions">
          {suggestions.map((meal, index) => (
            <article
              key={`${meal.name}-${index}`}
              data-testid={`card-pantry-meal-suggestion-${index}`}
              className="rounded-[20px] border border-border bg-card/80 p-4"
            >
              <div className="flex items-start justify-between gap-3">
                <h3 className="serif text-lg leading-snug text-foreground">{meal.name}</h3>
                <span className="grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-sunset-coral-soft text-destructive">
                  <Utensils size={15} aria-hidden="true" />
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-muted-foreground">{meal.summary}</p>
              <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1 text-[10px] font-semibold text-muted-foreground">
                <span className="inline-flex items-center gap-1"><Clock3 size={12} aria-hidden="true" /> {meal.prepMinutes} min</span>
                {meal.ingredients.length > 0 && <span className="truncate">Uses {meal.ingredients.slice(0, 3).join(', ')}</span>}
              </div>
              {onPlanSuggestion && (
                <button
                  type="button"
                  onClick={() => onPlanSuggestion(meal)}
                  data-testid={`button-plan-pantry-meal-${index}`}
                  aria-label={`Plan ${meal.name} in the next open dinner slot`}
                  className="bouncy mt-3 inline-flex min-h-9 items-center gap-2 rounded-full border border-primary/30 bg-sunset-sun-soft px-3.5 py-2 text-xs font-bold text-muted-foreground transition hover:bg-secondary/50 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
                >
                  <CalendarPlus size={14} aria-hidden="true" />
                  Plan this dinner
                </button>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  );
}

export function WasteStatsRibbon({ stats }: { stats: WasteStats }) {
  const metrics = [
    { key: 'saved', label: 'Money saved', value: money(stats.moneySaved), icon: <CircleDollarSign size={18} />, tint: 'bg-warning-soft text-warning' },
    { key: 'rescued', label: 'Food rescued', value: String(stats.foodRescued), icon: <Leaf size={18} />, tint: 'bg-success-soft text-success' },
    { key: 'avoided', label: 'Waste avoided', value: money(stats.wasteAvoided), icon: <PackageCheck size={18} />, tint: 'bg-sunset-sun-soft text-muted-foreground' },
    { key: 'streak', label: 'No-waste streak', value: `${stats.noWasteStreak} ${stats.noWasteStreak === 1 ? 'week' : 'weeks'}`, icon: <Check size={18} />, tint: 'bg-success-soft text-success' },
  ];

  return (
    <section aria-label="Your food-saving progress" data-testid="ribbon-waste-stats" className="rounded-[24px] border border-border bg-card p-4 sm:p-5">
      <div className="mb-3 flex items-center gap-2">
            <span className="grid h-8 w-8 place-items-center rounded-xl bg-secondary/45 text-success"><Sparkles size={16} aria-hidden="true" /></span>
        <div>
          <h2 className="serif text-lg text-foreground">Good things, adding up</h2>
          <p className="text-[11px] text-muted-foreground">A little progress is still progress.</p>
        </div>
      </div>
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-4">
        {metrics.map((metric) => (
          <div key={metric.key} data-testid={`stat-waste-${metric.key}`} className="min-w-0 rounded-[17px] bg-card px-3 py-3">
            <span className={`mb-2 grid h-8 w-8 place-items-center rounded-xl ${metric.tint}`} aria-hidden="true">{metric.icon}</span>
            <p className="truncate text-lg font-bold leading-tight text-foreground">{metric.value}</p>
            <p className="mt-1 text-[10px] font-medium leading-snug text-muted-foreground">{metric.label}</p>
          </div>
        ))}
      </div>
      {stats.wasteCost > 0 && (
        <p data-testid="text-waste-cost-note" className="mt-3 rounded-xl bg-error-soft px-3 py-2 text-xs leading-relaxed text-destructive">
          Logged food waste is estimated at {money(stats.wasteCost)}. This is just a helpful snapshot, not a score.
        </p>
      )}
      <p data-testid="text-waste-estimate-note" className="mt-3 text-[10px] leading-relaxed text-muted-foreground">
        Dollar totals include pantry items with a recorded value. Unpriced items still count in the food totals.
      </p>
    </section>
  );
}

export function GroceryNeedHint({ need }: { need: GroceryNeed }) {
  const covered = need.fullyCovered;
  const hintClass = covered
    ? 'border-success bg-success-soft text-success'
    : need.noMealUses
      ? 'border-secondary bg-warning-soft text-warning'
      : 'border-primary/30 bg-sunset-sun-soft text-muted-foreground';

  return (
    <aside
      aria-label="Pantry and meal plan match"
      data-testid="panel-grocery-need-hint"
      className={`rounded-[18px] border p-3.5 ${hintClass}`}
    >
      <div className="flex items-start gap-3">
        <span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-card/75" aria-hidden="true">
          {covered ? <Check size={16} /> : <Leaf size={16} />}
        </span>
        <div className="min-w-0 flex-1">
          <p data-testid="text-grocery-need-quantity" className="text-sm font-bold leading-snug">{need.quantityLabel}</p>
          <p data-testid="text-grocery-need-usage" className="mt-1 text-xs leading-relaxed opacity-85">{need.usageLabel}</p>
          {need.pantryMatches.length > 0 && (
            <p data-testid="text-grocery-pantry-matches" className="mt-2 text-[11px] leading-relaxed opacity-85">
              In your pantry: <span className="font-semibold">{need.pantryMatches.join(', ')}</span>
            </p>
          )}
          {need.noMealUses && (
            <p data-testid="text-grocery-no-meal-use" className="mt-2 text-[11px] leading-relaxed opacity-85">
              No planned dinner needs this yet. Keep it on the list only if it’s something you’d like to have.
            </p>
          )}
        </div>
      </div>
    </aside>
  );
}
