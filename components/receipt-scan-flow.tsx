'use client';

import { BodyPortal } from '@/components/body-portal';
import { forwardRef, useEffect, useImperativeHandle, useMemo, useRef, useState } from 'react';
import { useRequestReceiptPhotoUpload, useScanReceiptPhoto } from '@/lib/api/client';
import type { ReceiptScanResult } from '@/lib/api/client';
import { Check, CircleAlert, ExternalLink, Loader2, Plus, ReceiptText, RotateCcw, Sparkles, Trash2, X } from 'lucide-react';
import { BottomSheet } from '@/components/bottom-sheet';
import type { FreshnessItem, PurchaseEvent } from '@/lib/food-history';
import { likelyTripFor, suggestMatches } from '@/lib/receipt-matching';
import type { LineMatch, ReceiptLine, ReceiptReview, ReceiptSummary } from '@/lib/receipt-matching';
import { friendlyApiError } from '@/lib/api-error';
import { rememberedName, storeItemSearchUrl, type ReceiptNameEntry } from '@/lib/receipt-names';

export interface ReceiptScanFlowHandle { open: () => void }

interface ReceiptScanFlowProps {
  pantry: (FreshnessItem & { isDemo?: boolean })[];
  purchases: PurchaseEvent[];
  weeklyBudget: number;
  /** Names the household gave receipt lines before. */
  receiptNames: ReceiptNameEntry[];
  isFood: (name: string) => boolean;
  onSave: (review: ReceiptReview) => ReceiptSummary;
}

type DraftLine = ReceiptLine & { touched: boolean; lineTotalText: string; remembered?: boolean };
type Draft = {
  store: string;
  purchaseDate: string;
  totalText: string;
  subtotal: number | null;
  missing: string[];
  tripId: string;
  lines: DraftLine[];
  photo: Blob;
};

const money = (value: number) => new Intl.NumberFormat('en-US', { style: 'currency', currency: 'USD' }).format(value);
const todayKey = () => {
  const d = new Date();
  return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, '0')}-${String(d.getDate()).padStart(2, '0')}`;
};
const shortDate = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString(undefined, { month: 'short', day: 'numeric' });
const encodeMatch = (match: LineMatch) => match.kind === 'pantry' || match.kind === 'trip-item' ? `${match.kind}:${match.id}` : match.kind;
const decodeMatch = (value: string): LineMatch => {
  if (value === 'new' || value === 'price-only') return { kind: value };
  const [kind, ...rest] = value.split(':');
  return { kind: kind as 'pantry' | 'trip-item', id: rest.join(':') };
};

async function prepareReceiptPhoto(file: File): Promise<{ blob: Blob; base64: string }> {
  if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) throw new Error('Please choose a JPG, PNG, or WebP photo.');
  if (typeof createImageBitmap !== 'function') throw new Error('This browser can’t prepare receipt photos. You can still add a trip by hand.');
  const bitmap = await createImageBitmap(file);
  try {
    if (!bitmap.width || !bitmap.height) throw new Error('That image has no readable size. Try another photo.');
    const scale = Math.min(1, 1800 / bitmap.width, 1800 / bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Your browser couldn’t prepare this receipt photo.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => b ? resolve(b) : reject(new Error('Your browser couldn’t shrink this photo.')), 'image/jpeg', 0.84));
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read the photo.'));
      reader.onerror = () => reject(new Error('Could not read the photo.'));
      reader.readAsDataURL(blob);
    });
    const base64 = dataUrl.split(',')[1] ?? '';
    if (!base64) throw new Error('Could not read the photo.');
    if (base64.length > 4_500_000) throw new Error('That receipt photo is still too large. Try a closer crop.');
    return { blob, base64 };
  } finally {
    bitmap.close();
  }
}

const humanError = (error: unknown, fallback: string) =>
  friendlyApiError(error, fallback);

/**
 * Receipt capture shared by the pantry, shop, and spending screens. The photo is
 * read for line items and then dropped, unless someone ticks "Keep a copy".
 */
export const ReceiptScanFlow = forwardRef<ReceiptScanFlowHandle, ReceiptScanFlowProps>(function ReceiptScanFlow(
  { pantry, purchases, weeklyBudget, receiptNames, isFood, onSave },
  ref,
) {
  const scan = useScanReceiptPhoto();
  const requestUpload = useRequestReceiptPhotoUpload();
  const inputRef = useRef<HTMLInputElement>(null);
  const [draft, setDraft] = useState<Draft | null>(null);
  const [error, setError] = useState('');
  const [saveError, setSaveError] = useState('');
  const [keepCopy, setKeepCopy] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<ReceiptSummary | null>(null);
  // The saved note clears itself after a few seconds (it can also be closed).
  useEffect(() => {
    if (!saved) return;
    const timer = window.setTimeout(() => setSaved(null), 6000);
    return () => window.clearTimeout(timer);
  }, [saved]);

  useImperativeHandle(ref, () => ({
    open: () => { setError(''); setSaved(null); inputRef.current?.click(); },
  }), []);

  const estimatedTrips = useMemo(
    () => purchases.filter(p => !p.isDemo && p.actualTotal === undefined).sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt)),
    [purchases],
  );
  const realPantry = useMemo(() => pantry.filter(item => !item.isDemo), [pantry]);
  const tripItemsFor = (tripId: string) => purchases.find(p => p.id === tripId)?.items ?? [];

  const rematch = (lines: DraftLine[], tripId: string): DraftLine[] => {
    const fresh = suggestMatches(lines, realPantry, tripItemsFor(tripId), isFood);
    return lines.map((line, index) => line.touched ? line : { ...line, match: fresh[index].match });
  };

  const onFile = async (file?: File) => {
    if (!file) return;
    setError('');
    setDraft(null);
    try {
      const { blob, base64 } = await prepareReceiptPhoto(file);
      scan.mutate({ data: { imageData: base64, mimeType: 'image/jpeg' } }, {
        onSuccess: (result: ReceiptScanResult) => {
          const purchaseDate = result.purchaseDate ?? todayKey();
          const tripId = likelyTripFor(purchases, purchaseDate)?.id ?? '';
          const base: DraftLine[] = (result.items ?? []).map(item => {
            // A name someone in the household gave this line before beats the scan's guess.
            const remembered = rememberedName(receiptNames, result.store ?? '', item);
            const name = remembered ?? item.name;
            return {
              id: crypto.randomUUID(), name, suggestedName: name, quantity: item.quantity, unitPrice: item.unitPrice,
              lineTotal: item.lineTotal, lineTotalText: item.lineTotal.toFixed(2), match: { kind: 'new' }, touched: false,
              receiptText: item.receiptText, itemNumber: item.itemNumber, remembered: remembered !== undefined,
              ...(item.isFood === undefined ? {} : { isFood: item.isFood }),
            };
          });
          setKeepCopy(false);
          setSaveError('');
          setDraft({
            store: result.store ?? '', purchaseDate, totalText: result.total === null ? '' : result.total.toFixed(2),
            subtotal: result.subtotal ?? null, missing: result.missingFields, tripId, lines: rematch(base, tripId), photo: blob,
          });
        },
        onError: err => setError(humanError(err, 'We couldn’t read that receipt just now. Try a flatter, brighter photo.')),
      });
    } catch (err) {
      setError(humanError(err, 'That photo couldn’t be prepared. Try another one.'));
    }
  };

  const updateLine = (id: string, patch: Partial<DraftLine>) =>
    setDraft(current => current && { ...current, lines: current.lines.map(line => line.id === id ? { ...line, ...patch } : line) });

  const close = () => { setDraft(null); setSaveError(''); setKeepCopy(false); };

  const linesSum = draft ? draft.lines.reduce((sum, line) => sum + (Number(line.lineTotalText) || 0), 0) : 0;
  const totalValue = draft && draft.totalText.trim() !== '' ? Number(draft.totalText) : null;
  const totalInvalid = totalValue !== null && (!Number.isFinite(totalValue) || totalValue < 0);
  const gap = totalValue !== null && !totalInvalid ? totalValue - linesSum : 0;
  const badLine = draft?.lines.some(line => !line.name.trim() || !Number.isFinite(Number(line.lineTotalText)) || Number(line.lineTotalText) < 0 || line.lineTotalText.trim() === '');
  const usedTargets = new Set(draft?.lines.map(line => encodeMatch(line.match)).filter(v => v.includes(':')));

  const save = async () => {
    if (!draft || totalInvalid || badLine || !draft.purchaseDate) return;
    if (!draft.lines.length && totalValue === null) { setSaveError('Add a line or the total before saving.'); return; }
    setSaving(true);
    setSaveError('');
    let receiptUploadId: string | undefined;
    try {
      if (keepCopy) {
        const slot = await requestUpload.mutateAsync({ data: { name: 'receipt.jpg', size: draft.photo.size, contentType: 'image/jpeg' } });
        const put = await fetch(slot.uploadURL, { method: 'PUT', headers: { 'Content-Type': 'image/jpeg' }, body: draft.photo });
        if (!put.ok) throw new Error('upload failed');
        receiptUploadId = slot.uploadId;
      }
    } catch {
      setSaving(false);
      setSaveError('We couldn’t keep a copy just now. Untick “Keep a copy” to save the prices without it, or try again.');
      return;
    }
    const summary = onSave({
      store: draft.store,
      purchaseDate: draft.purchaseDate,
      total: totalValue,
      lines: draft.lines.map(line => ({ id: line.id, name: line.name.trim(), quantity: line.quantity, unitPrice: line.unitPrice, lineTotal: Math.round(Number(line.lineTotalText) * 100) / 100, match: line.match, receiptText: line.receiptText, itemNumber: line.itemNumber, suggestedName: line.suggestedName, isFood: line.isFood ?? isFood(line.name.trim()) })),
      replacePurchaseId: draft.tripId || undefined,
      receiptUploadId,
      weeklyBudget,
    });
    setSaving(false);
    setSaved(summary);
    close();
  };

  return <>
    <input ref={inputRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" aria-label="Choose a receipt photo" onChange={event => { void onFile(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} data-testid="input-receipt-photo"/>

    {(scan.isPending || error || saved) && <BodyPortal><div className="fixed inset-x-3 bottom-[calc(88px+env(safe-area-inset-bottom))] z-[55] mx-auto max-w-[460px] md:bottom-6" aria-live="polite">
      {scan.isPending && <div className="flex items-center gap-3 rounded-2xl border border-sunset-sun/70 bg-card px-4 py-3 text-[12px] font-semibold shadow-lg" data-testid="status-receipt-loading"><Loader2 className="animate-spin text-sunset-ocean" size={17}/>Reading every line of your receipt…</div>}
      {!scan.isPending && error && <div role="alert" className="flex items-start gap-3 rounded-2xl border border-sunset-coral/40 bg-sunset-error-soft px-4 py-3 text-[12px] shadow-lg" data-testid="status-receipt-error"><CircleAlert className="mt-0.5 shrink-0 text-sunset-coral" size={16}/><span className="flex-1">{error}</span><button type="button" onClick={() => { setError(''); inputRef.current?.click(); }} className="inline-flex shrink-0 items-center gap-1 font-bold text-sunset-ocean" data-testid="button-retry-receipt"><RotateCcw size={13}/> Try again</button><button type="button" onClick={() => setError('')} aria-label="Dismiss" className="shrink-0 text-muted-foreground"><X size={14}/></button></div>}
      {!scan.isPending && !error && saved && <div role="status" className="flex items-center gap-3 rounded-2xl border border-sunset-ocean/25 bg-sunset-success-soft px-4 py-3 text-[12px] font-semibold text-sunset-ocean shadow-lg" data-testid="status-receipt-saved"><Check size={17}/><span className="flex-1">{money(saved.total)} receipt saved{saved.realPrices ? ` · real prices on ${saved.realPrices} ${saved.realPrices === 1 ? 'item' : 'items'}` : ''}{saved.updatedTrip ? ' · estimate replaced' : ''}.</span><button type="button" onClick={() => setSaved(null)} aria-label="Dismiss" className="shrink-0"><X size={14}/></button></div>}
    </div></BodyPortal>}

    {draft && <BottomSheet title="Let’s check the slip" onClose={close}>
      <div className="space-y-4" data-testid="sheet-receipt-review">
        <p className="-mt-3 text-[13px] leading-relaxed text-muted-foreground">Fix anything we misread, then each line lands on the right pantry item with what you actually paid. Names you fix are remembered for next time.</p>
        <div className="grid grid-cols-2 gap-2.5">
          <label className="col-span-2 text-[11px] font-bold uppercase tracking-[.12em] text-muted-foreground">Store<input value={draft.store} maxLength={100} onChange={e => setDraft({ ...draft, store: e.target.value })} placeholder="Where was this?" className="field mt-1 h-11 text-[15px] normal-case tracking-normal" data-testid="input-receipt-store"/></label>
          <label className="text-[11px] font-bold uppercase tracking-[.12em] text-muted-foreground">Date<input type="date" value={draft.purchaseDate} onChange={e => setDraft({ ...draft, purchaseDate: e.target.value })} className="field mt-1 h-11 text-[15px] normal-case tracking-normal" data-testid="input-receipt-date"/></label>
          <label className="text-[11px] font-bold uppercase tracking-[.12em] text-muted-foreground">Total paid<div className="relative mt-1"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm text-muted-foreground">$</span><input type="number" min="0" step="0.01" inputMode="decimal" value={draft.totalText} onChange={e => setDraft({ ...draft, totalText: e.target.value })} placeholder="0.00" className="field h-11 pl-7 text-[15px] font-bold" aria-invalid={totalInvalid} data-testid="input-receipt-total"/></div></label>
        </div>
        {draft.missing.length > 0 && <p className="rounded-xl bg-sunset-sun-soft px-3 py-2 text-[11px] text-foreground" data-testid="notice-receipt-fields-missing">A few details were hard to read — please check the {draft.missing.map(f => f === 'purchaseDate' ? 'date' : f).join(', ')}.</p>}

        <label className="block text-[11px] font-bold uppercase tracking-[.12em] text-muted-foreground">Which trip is this?
          <select value={draft.tripId} onChange={e => setDraft({ ...draft, tripId: e.target.value, lines: rematch(draft.lines, e.target.value) })} className="field mt-1 h-11 text-[15px] normal-case tracking-normal" data-testid="select-receipt-trip">
            <option value="">A new trip</option>
            {estimatedTrips.map(trip => <option key={trip.id} value={trip.id}>Update the {shortDate(trip.purchasedAt)} estimate · {money(trip.estimatedTotal)}</option>)}
          </select>
        </label>
        {draft.tripId && <p className="-mt-2 text-[10px] text-sunset-ocean" data-testid="text-receipt-trip-note">The real total replaces that estimate — the trip is only counted once.</p>}

        <div>
          <div className="mb-2 flex items-end justify-between"><p className="text-[11px] font-bold uppercase tracking-[.12em] text-muted-foreground">{draft.lines.length} {draft.lines.length === 1 ? 'line' : 'lines'}</p><p className="text-[12px] tabular-nums text-muted-foreground">Lines add up to {money(linesSum)}</p></div>
          {draft.lines.length === 0 && <p className="rounded-xl border border-dashed border-border px-3 py-4 text-center text-[11px] text-muted-foreground">We couldn’t pick out separate lines. Add the ones you care about, or just save the total.</p>}
          <ul className="space-y-2" data-testid="list-receipt-lines">
            {draft.lines.map(line => {
              const value = encodeMatch(line.match);
              const trip = tripItemsFor(draft.tripId);
              return <li key={line.id} className="rounded-2xl border border-border/80 bg-background/60 p-2.5" data-testid={`row-receipt-line-${line.id}`}>
                <div className="flex gap-2">
                  <input value={line.name} maxLength={120} onChange={e => updateLine(line.id, { name: e.target.value })} aria-label="Item name" placeholder="Item name" className="field h-10 min-w-0 flex-1 text-[15px] font-semibold" data-testid={`input-line-name-${line.id}`}/>
                  <div className="relative w-[88px] shrink-0"><span className="absolute left-2.5 top-1/2 -translate-y-1/2 text-[13px] text-muted-foreground">$</span><input type="number" min="0" step="0.01" inputMode="decimal" value={line.lineTotalText} onChange={e => updateLine(line.id, { lineTotalText: e.target.value })} aria-label={`Price for ${line.name || 'item'}`} className="field h-10 pl-5 text-right text-[15px] font-bold tabular-nums" data-testid={`input-line-price-${line.id}`}/></div>
                  <button type="button" onClick={() => setDraft({ ...draft, lines: draft.lines.filter(l => l.id !== line.id) })} aria-label={`Remove ${line.name || 'line'}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-sunset-error-soft hover:text-sunset-coral" data-testid={`button-remove-line-${line.id}`}><Trash2 size={14}/></button>
                </div>
                <div className="mt-1.5 flex items-center gap-2">
                  {line.quantity !== 1 && <span className="shrink-0 rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">×{line.quantity}</span>}
                  {line.match.kind === 'new' && (() => { const food = line.isFood ?? isFood(line.name); return <button type="button" onClick={() => updateLine(line.id, { isFood: !food, touched: true })} aria-pressed={!food} aria-label={food ? `${line.name || 'This line'} is food. Tap if it isn’t.` : `${line.name || 'This line'} goes on the Household shelf. Tap if it’s food.`} className={`h-10 shrink-0 rounded-full border px-3 text-[12px] font-semibold ${food ? 'border-border bg-card text-muted-foreground' : 'border-sunset-ocean/40 bg-sunset-success-soft text-sunset-ocean'}`} data-testid={`button-line-food-${line.id}`}>{food ? 'Food' : 'Household'}</button>; })()}
                  <select value={value} onChange={e => updateLine(line.id, { match: decodeMatch(e.target.value), touched: true })} aria-label={`Where ${line.name || 'this line'} goes`} className="field h-10 min-w-0 flex-1 text-[14px]" data-testid={`select-line-match-${line.id}`}>
                    <option value="new">New in the pantry</option>
                    <option value="price-only">Just remember the price</option>
                    {trip.length > 0 && <optgroup label="On that trip">{trip.map(item => { const v = `trip-item:${item.id}`; return <option key={v} value={v} disabled={v !== value && usedTargets.has(v)}>{item.name}</option>; })}</optgroup>}
                    {realPantry.length > 0 && <optgroup label="Already in the pantry">{realPantry.map(item => { const v = `pantry:${item.id}`; return <option key={v} value={v} disabled={v !== value && usedTargets.has(v)}>{item.name}{item.paidPrice !== undefined ? ' (has a real price)' : ''}</option>; })}</optgroup>}
                  </select>
                </div>
                {(line.receiptText || line.itemNumber || line.remembered) && <div className="mt-1.5 flex min-w-0 flex-wrap items-center gap-x-2 gap-y-1 px-1 text-[11.5px] text-muted-foreground" data-testid={`text-line-source-${line.id}`}>
                  {line.remembered && line.name === line.suggestedName && <span className="inline-flex items-center gap-1 rounded-full bg-sunset-success-soft px-2 py-0.5 font-semibold text-sunset-ocean"><Sparkles size={10}/>Your name from last time</span>}
                  {(line.receiptText || line.itemNumber) && <span className="min-w-0 truncate font-mono tracking-tight">{[line.receiptText, line.itemNumber && `#${line.itemNumber}`].filter(Boolean).join(' · ')}</span>}
                  {storeItemSearchUrl(draft.store, line.itemNumber) && <a href={storeItemSearchUrl(draft.store, line.itemNumber)} target="_blank" rel="noopener noreferrer" className="inline-flex shrink-0 items-center gap-1 font-semibold text-sunset-ocean underline underline-offset-2" data-testid={`link-line-lookup-${line.id}`}>Look it up at Target<ExternalLink size={10}/></a>}
                </div>}
              </li>;
            })}
          </ul>
          <button type="button" onClick={() => setDraft({ ...draft, lines: [...draft.lines, { id: crypto.randomUUID(), name: '', quantity: 1, unitPrice: null, lineTotal: 0, lineTotalText: '', match: { kind: 'new' }, touched: true }] })} className="mt-2 inline-flex h-9 items-center gap-1.5 rounded-full border border-dashed border-sunset-ocean/40 px-3.5 text-[11px] font-bold text-sunset-ocean hover:bg-sunset-success-soft" data-testid="button-add-receipt-line"><Plus size={13}/> Add a line we missed</button>
          {Math.abs(gap) >= 1 && draft.lines.length > 0 && <p className="mt-2 text-[12px] leading-relaxed text-muted-foreground" data-testid="text-receipt-gap">{gap > 0 ? `${money(gap)} of the total isn’t in the lines — usually tax or a bag fee. That’s fine.` : `The lines come to ${money(-gap)} more than the total. Worth a quick look for a doubled line.`}</p>}
        </div>

        <label className="flex cursor-pointer items-start gap-3 rounded-2xl bg-muted/60 px-3.5 py-3" data-testid="label-keep-receipt">
          <input type="checkbox" checked={keepCopy} onChange={e => setKeepCopy(e.target.checked)} className="mt-0.5 h-4 w-4 accent-sunset-ocean" data-testid="checkbox-keep-receipt"/>
          <span><span className="block text-[14px] font-bold">Keep a copy of this receipt</span><span className="mt-0.5 block text-[12px] leading-relaxed text-muted-foreground">Off by default — we read it, then let it go. If kept, only your household can see it, from this trip in spending history.</span></span>
        </label>
        {saveError && <p role="alert" className="rounded-xl bg-sunset-error-soft px-3 py-2 text-[11px]" data-testid="text-receipt-save-error">{saveError}</p>}
        {(totalInvalid || badLine) && <p className="text-[10px] text-destructive">Each line needs a name and a price of $0 or more.</p>}
        <button type="button" onClick={() => void save()} disabled={saving || totalInvalid || Boolean(badLine) || !draft.purchaseDate} className="flex h-12 w-full items-center justify-center gap-2 rounded-full bg-sunset-ocean text-[13px] font-bold text-white transition hover:-translate-y-0.5 disabled:opacity-50" data-testid="button-save-receipt">{saving ? <Loader2 className="animate-spin" size={16}/> : <ReceiptText size={16}/>}{saving ? 'Saving…' : 'Save real prices'}</button>
      </div>
    </BottomSheet>}
  </>;
});

export default ReceiptScanFlow;
