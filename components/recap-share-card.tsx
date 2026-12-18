'use client';

import { useEffect, useMemo, useState } from 'react';
import { Download, LoaderCircle, Share2 } from 'lucide-react';
import { BottomSheet } from '@/components/bottom-sheet';
import { buildWasteStats, calculateSavingsBreakdown, localDateKey, mondayOf } from '@/lib/food-history';
import type { CheaperSwapEvent, FoodUseEvent, MealMadeEvent, OverbuyAvoidedEvent, PurchaseEvent } from '@/lib/food-history';
import type { SavingsGoal, SavingsGoalProgress } from '@/lib/savings-goals';

export type RecapCardPeriod = 'week' | 'month';

export interface RecapCardInput {
  purchases: PurchaseEvent[];
  foodUses: FoodUseEvent[];
  cheaperSwaps: CheaperSwapEvent[];
  mealsMade: MealMadeEvent[];
  overbuyAvoided: OverbuyAvoidedEvent[];
}

/**
 * Everything printed on the share card. Deliberately has no budget or grocery
 * fields so neither can ever leak into a shared image.
 */
export interface RecapCardContent {
  periodLabel: string;
  heading: string;
  savedAmount: number;
  rescuedCount: number;
  mealsAtHome: number;
  topMeal: string | null;
  noWasteStreak: number;
  goal: { emoji: string; name: string; percent: number; target?: number } | null;
}

const money = (amount: number) =>
  new Intl.NumberFormat(undefined, { style: 'currency', currency: 'USD', maximumFractionDigits: 0 }).format(amount);

export function buildRecapCardContent(
  input: RecapCardInput,
  period: RecapCardPeriod,
  goal: { goal: SavingsGoal; progress: SavingsGoalProgress } | null,
  today = localDateKey(),
): RecapCardContent {
  const savings = calculateSavingsBreakdown(input, period, today);
  const start = savings.periodStart;
  const inPeriod = (date: string) => date.slice(0, 10) >= start && date.slice(0, 10) <= today;
  const meals = input.mealsMade.filter((event) => !event.isDemo && inPeriod(event.madeAt));
  const counts = new Map<string, number>();
  for (const meal of meals) counts.set(meal.name, (counts.get(meal.name) ?? 0) + 1);
  const topMeal = [...counts.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))[0]?.[0] ?? null;
  const rescuedCount = input.foodUses.filter((event) =>
    !event.isDemo && inPeriod(event.usedAt) && event.disposition !== 'tossed' && event.freshnessAtUse === 'before',
  ).length;
  const streak = buildWasteStats({ ...input, today }).noWasteStreak;
  const monthName = new Date(`${today}T12:00:00`).toLocaleDateString(undefined, { month: 'long' });
  const weekLabel = new Date(`${mondayOf(today)}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
  return {
    periodLabel: period === 'week' ? `Week of ${weekLabel}` : monthName,
    heading: period === 'week' ? 'This week our kitchen saved' : `In ${monthName} our kitchen saved`,
    savedAmount: Math.round(savings.totalSaved),
    rescuedCount,
    mealsAtHome: meals.length,
    topMeal,
    noWasteStreak: streak,
    goal: goal ? {
      emoji: goal.goal.emoji ?? '✨',
      name: goal.goal.name,
      percent: goal.progress.percent,
      target: goal.goal.includeTargetOnRecap ? goal.goal.targetAmount : undefined,
    } : null,
  };
}

function roundedRect(ctx: CanvasRenderingContext2D, x: number, y: number, w: number, h: number, r: number) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

function fitText(ctx: CanvasRenderingContext2D, text: string, maxWidth: number): string {
  if (ctx.measureText(text).width <= maxWidth) return text;
  let value = text;
  while (value.length > 1 && ctx.measureText(`${value}…`).width > maxWidth) value = value.slice(0, -1);
  return `${value.trimEnd()}…`;
}

export async function renderRecapCard(content: RecapCardContent): Promise<Blob> {
  await document.fonts?.ready;
  const W = 1080;
  const H = 1920;
  const canvas = document.createElement('canvas');
  canvas.width = W;
  canvas.height = H;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('Canvas is not available in this browser.');
  const serif = "'Fraunces', Georgia, serif";
  const sans = "'DM Sans', system-ui, sans-serif";

  const sky = ctx.createLinearGradient(0, 0, 0, H);
  sky.addColorStop(0, '#1E2F4F');
  sky.addColorStop(0.42, '#3E6778');
  sky.addColorStop(0.72, '#D87163');
  sky.addColorStop(0.88, '#F08C5B');
  sky.addColorStop(1, '#E5C48A');
  ctx.fillStyle = sky;
  ctx.fillRect(0, 0, W, H);

  // Low sun with soft rings, sitting behind the stats card.
  ctx.fillStyle = 'rgba(229,196,138,0.95)';
  ctx.beginPath(); ctx.arc(W / 2, 1180, 250, 0, Math.PI * 2); ctx.fill();
  ctx.strokeStyle = 'rgba(255,248,238,0.18)';
  ctx.lineWidth = 26;
  for (const radius of [330, 420]) { ctx.beginPath(); ctx.arc(W / 2, 1180, radius, 0, Math.PI * 2); ctx.stroke(); }

  ctx.fillStyle = '#FFF8EE';
  ctx.textAlign = 'left';
  ctx.font = `700 42px ${serif}`;
  ctx.fillText('Cartucopia', 90, 150);
  ctx.font = `700 30px ${sans}`;
  ctx.fillStyle = 'rgba(255,248,238,0.72)';
  ctx.textAlign = 'right';
  ctx.fillText(content.periodLabel.toUpperCase(), W - 90, 150);

  ctx.textAlign = 'left';
  ctx.fillStyle = 'rgba(255,248,238,0.88)';
  ctx.font = `600 48px ${sans}`;
  ctx.fillText(content.heading, 90, 380);
  ctx.fillStyle = '#E5C48A';
  ctx.font = `800 230px ${serif}`;
  ctx.fillText(money(content.savedAmount), 80, 610);
  ctx.fillStyle = 'rgba(255,248,238,0.7)';
  ctx.font = `500 30px ${sans}`;
  ctx.fillText('Estimated from our groceries and the food we used up.', 90, 680);

  // Stats card
  const cardY = 860;
  const rows: [string, string][] = [
    [String(content.rescuedCount), content.rescuedCount === 1 ? 'food rescued before it went' : 'foods rescued before they went'],
    [String(content.mealsAtHome), content.mealsAtHome === 1 ? 'dinner made at home' : 'dinners made at home'],
  ];
  if (content.noWasteStreak > 0) rows.push([`${content.noWasteStreak}`, content.noWasteStreak === 1 ? 'week with no food tossed' : 'weeks in a row, no food tossed']);
  const cardH = 140 + rows.length * 120 + (content.topMeal ? 120 : 0);
  ctx.fillStyle = 'rgba(255,248,238,0.94)';
  roundedRect(ctx, 70, cardY, W - 140, cardH, 56);
  ctx.fill();
  let y = cardY + 130;
  for (const [value, label] of rows) {
    ctx.fillStyle = '#D87163';
    ctx.font = `800 76px ${serif}`;
    ctx.fillText(value, 130, y);
    const valueWidth = ctx.measureText(value).width;
    ctx.fillStyle = '#1E2F4F';
    ctx.font = `600 38px ${sans}`;
    ctx.fillText(fitText(ctx, label, W - 300 - valueWidth), 150 + valueWidth + 16, y - 8);
    y += 120;
  }
  if (content.topMeal) {
    ctx.fillStyle = '#3E6778';
    ctx.font = `700 28px ${sans}`;
    ctx.fillText('MOST-MADE DINNER', 130, y - 40);
    ctx.fillStyle = '#1E2F4F';
    ctx.font = `700 50px ${serif}`;
    ctx.fillText(fitText(ctx, content.topMeal, W - 260), 130, y + 20);
  }

  if (content.goal) {
    const goalY = cardY + cardH + 60;
    ctx.fillStyle = 'rgba(30,47,79,0.82)';
    roundedRect(ctx, 70, goalY, W - 140, 230, 48);
    ctx.fill();
    ctx.font = `64px ${sans}`;
    ctx.fillText(content.goal.emoji, 120, goalY + 100);
    ctx.fillStyle = '#FFF8EE';
    ctx.font = `700 40px ${sans}`;
    ctx.fillText(fitText(ctx, `Saving for ${content.goal.name}`, W - 360), 220, goalY + 90);
    ctx.fillStyle = 'rgba(255,248,238,0.25)';
    roundedRect(ctx, 120, goalY + 140, W - 240, 30, 15); ctx.fill();
    ctx.fillStyle = '#F08C5B';
    roundedRect(ctx, 120, goalY + 140, Math.max(30, (W - 240) * content.goal.percent / 100), 30, 15); ctx.fill();
    ctx.fillStyle = '#E5C48A';
    ctx.font = `800 36px ${sans}`;
    ctx.textAlign = 'right';
    ctx.fillText(content.goal.target ? `${content.goal.percent}% of ${money(content.goal.target)}` : `${content.goal.percent}%`, W - 120, goalY + 90);
    ctx.textAlign = 'left';
  }

  ctx.fillStyle = '#1E2F4F';
  ctx.textAlign = 'center';
  ctx.font = `700 34px ${sans}`;
  ctx.fillText('Shop the fridge first.', W / 2, H - 110);

  return await new Promise<Blob>((resolve, reject) =>
    canvas.toBlob((blob) => (blob ? resolve(blob) : reject(new Error('Could not make the image.'))), 'image/png'),
  );
}

export function RecapShareSheet({ input, goal, onClose }: {
  input: RecapCardInput;
  goal: { goal: SavingsGoal; progress: SavingsGoalProgress } | null;
  onClose: () => void;
}) {
  const [period, setPeriod] = useState<RecapCardPeriod>('week');
  const [image, setImage] = useState<{ blob: Blob; url: string } | null>(null);
  const [error, setError] = useState('');
  const [status, setStatus] = useState('');
  const content = useMemo(() => buildRecapCardContent(input, period, goal), [input, period, goal]);

  useEffect(() => {
    let cancelled = false;
    let createdUrl = '';
    setImage(null);
    setError('');
    renderRecapCard(content)
      .then((blob) => {
        if (cancelled) return;
        createdUrl = URL.createObjectURL(blob);
        setImage({ blob, url: createdUrl });
      })
      .catch(() => { if (!cancelled) setError('We couldn’t draw the card on this device.'); });
    return () => { cancelled = true; if (createdUrl) URL.revokeObjectURL(createdUrl); };
  }, [content]);

  const fileName = `cartucopia-${period}-recap.png`;
  const share = async () => {
    if (!image) return;
    setStatus('');
    const file = new File([image.blob], fileName, { type: 'image/png' });
    if (navigator.canShare?.({ files: [file] })) {
      try {
        await navigator.share({ files: [file], title: 'Our Cartucopia recap' });
        return;
      } catch (shareError) {
        if (shareError instanceof DOMException && shareError.name === 'AbortError') return;
      }
    }
    setStatus('Sharing images isn’t available here. Use “Save image” instead.');
  };
  const save = () => {
    if (!image) return;
    const link = document.createElement('a');
    link.href = image.url;
    link.download = fileName;
    link.click();
    setStatus('Saved. Look for it in your downloads or photos.');
  };

  return <BottomSheet title="Share your recap" onClose={onClose}>
    <div className="mb-4 flex gap-1 rounded-full bg-sunset-sun/30 p-1" role="group" aria-label="Recap period">
      {(['week', 'month'] as const).map((value) => <button key={value} type="button" aria-pressed={period === value} onClick={() => setPeriod(value)} className={`min-h-10 flex-1 rounded-full text-xs font-bold ${period === value ? 'bg-card text-sunset-denim shadow-sm' : 'text-sunset-ocean'}`} data-testid={`button-recap-card-${value}`}>{value === 'week' ? 'This week' : 'This month'}</button>)}
    </div>
    <div className="mx-auto aspect-[9/16] w-full max-w-[min(260px,max(140px,calc((var(--app-height,100dvh)-360px)*9/16)))] overflow-hidden rounded-[22px] bg-sunset-denim shadow-lg" data-testid="img-recap-share-card">
      {image ? <img src={image.url} alt={`${content.heading} ${money(content.savedAmount)}`} className="h-full w-full object-cover"/> : <div className="grid h-full place-items-center text-sunset-sun">{error ? <p className="px-6 text-center text-xs">{error}</p> : <LoaderCircle className="animate-spin" size={26}/>}</div>}
    </div>
    <p className="mt-3 text-center text-[11px] leading-relaxed text-sunset-ocean">The card shows savings and wins only. Your budget and grocery list stay private.</p>
    <div className="mt-4 grid grid-cols-2 gap-2">
      <button type="button" onClick={save} disabled={!image} className="flex min-h-12 items-center justify-center gap-2 rounded-full border border-border text-sm font-semibold text-sunset-denim disabled:opacity-50" data-testid="button-save-recap-image"><Download size={16}/> Save image</button>
      <button type="button" onClick={() => { void share(); }} disabled={!image} className="flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary text-sm font-semibold text-primary-foreground disabled:opacity-50" data-testid="button-share-recap-image"><Share2 size={16}/> Share</button>
    </div>
    {status && <p role="status" className="mt-3 text-center text-xs font-semibold text-sunset-denim">{status}</p>}
  </BottomSheet>;
}

export default RecapShareSheet;
