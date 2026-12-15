import { useMemo, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useScanReceiptPhoto } from '@workspace/api-client-react';
import type { ReceiptScanResult } from '@workspace/api-client-react';
import type { PurchaseEvent } from '@/lib/food-history';
import { Form } from '@/components/ui/form';
import {
  ArrowDownRight, ArrowUpRight, Camera, Check, ChevronDown, CircleAlert,
  Clock3, Plus, ReceiptText, RotateCcw, Sparkles, Upload, X,
} from 'lucide-react';

export interface SpendingPageProps {
  purchases: PurchaseEvent[];
  currentBudget: number;
  usualStore: string;
  onSavePurchase: (purchase: PurchaseEvent, replacePurchaseId?: string) => void;
}

type ReceiptDraft = { missingFields: ReceiptScanResult['missingFields'] };
type ReceiptFormValues = { store: string; purchaseDate: string; total: string };
type ManualFormValues = { store: string; purchaseDate: string; total: string; note: string };

const money = (value: number) => new Intl.NumberFormat('en-US', {
  style: 'currency', currency: 'USD', maximumFractionDigits: 2,
}).format(value);

const dateKey = (date = new Date()) => {
  const year = date.getFullYear();
  const month = String(date.getMonth() + 1).padStart(2, '0');
  const day = String(date.getDate()).padStart(2, '0');
  return `${year}-${month}-${day}`;
};

const weekStartFor = (key: string) => {
  const date = new Date(`${key}T12:00:00`);
  date.setDate(date.getDate() - ((date.getDay() + 6) % 7));
  return dateKey(date);
};

const labelDate = (key: string) => new Date(`${key}T12:00:00`).toLocaleDateString(undefined, {
  weekday: 'short', month: 'short', day: 'numeric',
});

const storeLabel = (purchase: PurchaseEvent) => {
  if (purchase.store) return purchase.store;
  const stores = [...new Set(purchase.items.map((item) => item.store).filter(Boolean))];
  return stores.length === 1 ? stores[0] : stores.length > 1 ? 'Multiple stores' : 'Store not noted';
};

const humanError = (error: unknown) => {
  if (error && typeof error === 'object' && 'message' in error && typeof error.message === 'string') return error.message;
  return 'We couldn’t read that receipt just now. Try another photo, or enter the trip by hand.';
};

export default function SpendingPage({ purchases, currentBudget, usualStore, onSavePurchase }: SpendingPageProps) {
  const scan = useScanReceiptPhoto();
  const fileRef = useRef<HTMLInputElement>(null);
  const [manualOpen, setManualOpen] = useState(false);
  const [manualReplaceId, setManualReplaceId] = useState('');
  const [receiptDraft, setReceiptDraft] = useState<ReceiptDraft | null>(null);
  const [receiptReplaceId, setReceiptReplaceId] = useState('');
  const [receiptError, setReceiptError] = useState('');
  const [savedMessage, setSavedMessage] = useState('');
  const receiptForm = useForm<ReceiptFormValues>({
    defaultValues: { store: '', purchaseDate: dateKey(), total: '' },
  });
  const manualForm = useForm<ManualFormValues>({
    defaultValues: { store: usualStore, purchaseDate: dateKey(), total: '', note: '' },
  });

  const today = dateKey();
  const weekStart = weekStartFor(today);
  const weekEnd = (() => {
    const date = new Date(`${weekStart}T12:00:00`);
    date.setDate(date.getDate() + 6);
    return dateKey(date);
  })();
  const thisWeek = useMemo(
    () => purchases.filter((purchase) => purchase.purchasedAt >= weekStart && purchase.purchasedAt <= weekEnd),
    [purchases, weekStart, weekEnd],
  );
  const weekTotal = thisWeek.reduce((sum, purchase) => sum + (purchase.actualTotal ?? purchase.estimatedTotal), 0);
  const actualWeekTotal = thisWeek.reduce((sum, purchase) => sum + (purchase.actualTotal ?? 0), 0);
  const estimateWeekTotal = thisWeek.reduce((sum, purchase) => sum + (purchase.actualTotal === undefined ? purchase.estimatedTotal : 0), 0);
  const budget = Math.max(0, currentBudget);
  const progress = budget > 0 ? Math.min(100, (weekTotal / budget) * 100) : weekTotal > 0 ? 100 : 0;
  const remaining = Math.max(0, budget - weekTotal);
  const overBudget = weekTotal > budget && budget > 0;

  const dailyBars = useMemo(() => {
    const monday = new Date(`${weekStart}T12:00:00`);
    const rows = Array.from({ length: 7 }, (_, index) => {
      const day = new Date(monday);
      day.setDate(day.getDate() + index);
      const key = dateKey(day);
      const spent = thisWeek.filter((purchase) => purchase.purchasedAt === key)
        .reduce((sum, purchase) => sum + (purchase.actualTotal ?? purchase.estimatedTotal), 0);
      return { key, day: day.toLocaleDateString(undefined, { weekday: 'short' }), spent, future: key > today };
    });
    const peak = Math.max(1, ...rows.map((row) => row.spent));
    return rows.map((row) => ({ ...row, height: row.spent ? Math.max(12, (row.spent / peak) * 100) : 5 }));
  }, [thisWeek, weekStart, today]);

  const history = useMemo(
    () => [...purchases].sort((a, b) => b.purchasedAt.localeCompare(a.purchasedAt)),
    [purchases],
  );
  const estimatedPurchases = history.filter((purchase) => purchase.actualTotal === undefined);
  const totalRecorded = purchases.reduce((sum, purchase) => sum + (purchase.actualTotal ?? purchase.estimatedTotal), 0);
  const actualRecorded = purchases.reduce((sum, purchase) => sum + (purchase.actualTotal ?? 0), 0);
  const missingReceiptDetails = receiptDraft?.missingFields
    .map((field) => field === 'purchaseDate' ? 'date' : field)
    .join(', ');

  const openManual = () => {
    manualForm.reset({ store: usualStore, purchaseDate: today, total: '', note: '' });
    setManualReplaceId('');
    setManualOpen(true);
  };

  const openFilePicker = () => {
    setReceiptError('');
    fileRef.current?.click();
  };

  const scanReceipt = async (file?: File) => {
    if (!file) return;
    setReceiptError('');
    setReceiptDraft(null);
    if (!['image/jpeg', 'image/png', 'image/webp'].includes(file.type)) {
      setReceiptError('Please choose a JPG, PNG, or WebP image.');
      return;
    }
    let bitmap: ImageBitmap | undefined;
    try {
      if (typeof createImageBitmap !== 'function') throw new Error('This browser can’t prepare receipt photos. Enter the trip by hand instead.');
      bitmap = await createImageBitmap(file);
      if (!bitmap.width || !bitmap.height) throw new Error('This image has no readable dimensions. Try another photo.');
      const scale = Math.min(1, 1800 / bitmap.width, 1800 / bitmap.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Your browser could not prepare this receipt photo.');
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      bitmap = undefined;
      const compressed = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob((blob) => blob ? resolve(blob) : reject(new Error('Your browser could not shrink this photo.')), 'image/jpeg', 0.84);
      });
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('Could not read image'));
        reader.onerror = () => reject(new Error('Could not read image'));
        reader.readAsDataURL(compressed);
      });
      const imageData = dataUrl.split(',')[1];
      if (!imageData) throw new Error('Could not read image');
      if (imageData.length > 4_500_000) throw new Error('That receipt photo is still too large. Try a closer crop.');
      scan.mutate({ data: { imageData, mimeType: 'image/jpeg' } }, {
        onSuccess: (result: ReceiptScanResult) => {
          receiptForm.reset({
            store: result.store ?? '',
            purchaseDate: result.purchaseDate ?? today,
            total: result.total === null ? '' : String(result.total),
          });
          setReceiptDraft({ missingFields: result.missingFields });
          setReceiptReplaceId('');
        },
        onError: (error) => setReceiptError(humanError(error)),
      });
    } catch (error) {
      setReceiptError(humanError(error));
    } finally {
      bitmap?.close();
    }
  };

  const clearReceipt = () => {
    setReceiptDraft(null);
    setReceiptError('');
    setReceiptReplaceId('');
    receiptForm.reset({ store: '', purchaseDate: today, total: '' });
    if (fileRef.current) fileRef.current.value = '';
  };

  const saveReceipt = receiptForm.handleSubmit((values) => {
    if (!receiptDraft) return;
    const total = Number(values.total);
    if (!values.store.trim() || !values.purchaseDate || !Number.isFinite(total) || total < 0) {
      setReceiptError('Add a store, date, and non-negative total before saving.');
      return;
    }
    const replaced = purchases.find((purchase) => purchase.id === receiptReplaceId);
    const saved: PurchaseEvent = {
      id: replaced?.id ?? crypto.randomUUID(),
      purchasedAt: values.purchaseDate,
      items: replaced?.items ?? [],
      estimatedTotal: replaced?.estimatedTotal ?? total,
      actualTotal: total,
      weeklyBudget: replaced?.weeklyBudget ?? currentBudget,
      store: values.store.trim(),
      source: 'receipt',
      note: replaced?.note,
    };
    onSavePurchase(saved, replaced?.id);
    setSavedMessage(`${money(total)} receipt saved${replaced ? ' — estimate replaced' : ''}.`);
    clearReceipt();
  });

  const saveManual = manualForm.handleSubmit((values) => {
    const total = Number(values.total);
    if (!values.store.trim() || !values.purchaseDate || !Number.isFinite(total) || total < 0) return;
    const replaced = purchases.find((purchase) => purchase.id === manualReplaceId);
    const saved: PurchaseEvent = {
      id: replaced?.id ?? crypto.randomUUID(),
      purchasedAt: values.purchaseDate,
      items: replaced?.items ?? [],
      estimatedTotal: replaced?.estimatedTotal ?? total,
      actualTotal: total,
      weeklyBudget: replaced?.weeklyBudget ?? currentBudget,
      store: values.store.trim(),
      source: 'manual',
      note: values.note.trim() || replaced?.note,
    };
    onSavePurchase(saved, replaced?.id);
    setSavedMessage(`${money(total)} trip ${replaced ? 'updated with the actual total' : 'added to the board'}.`);
    manualForm.reset({ store: usualStore, purchaseDate: today, total: '', note: '' });
    setManualReplaceId('');
    setManualOpen(false);
  });

  const closeManual = () => {
    setManualOpen(false);
    manualForm.reset({ store: usualStore, purchaseDate: today, total: '', note: '' });
    setManualReplaceId('');
  };

  return (
    <div className="space-y-8 pb-4" data-testid="page-spending">
      <header className="relative flex flex-col justify-between gap-5 overflow-hidden rounded-[28px] border border-sunset-sun/60 bg-background px-5 py-6 sm:flex-row sm:items-end sm:px-8 sm:py-7">
        <div aria-hidden="true" className="pointer-events-none absolute -right-8 -top-14 h-48 w-48 rotate-12 rounded-[38%] border-[18px] border-sunset-sun/25"/>
        <div className="relative">
          <h1 className="serif text-[36px] leading-[1.04] text-foreground sm:text-[44px]" data-testid="text-spending-title">Grocery spending</h1>
          <p className="mt-2 max-w-lg text-[13px] leading-relaxed text-muted-foreground">A shared little record of what came home, and what it cost.</p>
        </div>
        <div className="relative flex flex-wrap gap-2">
          <button type="button" onClick={() => manualOpen ? closeManual() : openManual()} className="inline-flex h-11 items-center gap-2 rounded-full border border-sunset-sun/60 bg-card px-4 text-[12px] font-bold text-foreground transition duration-200 hover:-translate-y-0.5 hover:bg-sunset-sun-soft focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-sunset-ocean" data-testid="button-add-manual-trip"><Plus size={15}/> Add a trip</button>
          <button type="button" onClick={openFilePicker} disabled={scan.isPending} className="inline-flex h-11 items-center gap-2 rounded-full bg-sunset-salmon px-4 text-[12px] font-bold text-sunset-denim shadow-md transition duration-200 hover:-translate-y-0.5 hover:shadow-lg disabled:cursor-wait disabled:opacity-60" data-testid="button-scan-receipt"><Camera size={16}/>{scan.isPending ? 'Reading receipt…' : 'Scan or upload'}</button>
          <input ref={fileRef} type="file" accept="image/jpeg,image/png,image/webp" capture="environment" className="sr-only" aria-label="Choose a receipt photo" onChange={(event) => { void scanReceipt(event.currentTarget.files?.[0]); event.currentTarget.value = ''; }} data-testid="input-receipt-photo"/>
        </div>
      </header>

      {savedMessage && <div role="status" aria-live="polite" className="flex items-center gap-2 rounded-2xl border border-sunset-ocean/20 bg-sunset-success-soft px-4 py-3 text-[12px] font-semibold text-sunset-ocean" data-testid="status-purchase-saved"><Check size={16}/>{savedMessage}<button type="button" className="ml-auto rounded-full p-1 hover:bg-white/50" onClick={() => setSavedMessage('')} aria-label="Dismiss saved message" data-testid="button-dismiss-saved-message"><X size={14}/></button></div>}

      {scan.isPending && <section aria-live="polite" className="rounded-[24px] border border-sunset-sun/60 bg-card p-5" data-testid="status-receipt-loading">
        <div className="flex items-center gap-4"><div className="grid h-12 w-12 place-items-center rounded-2xl bg-sunset-sun-soft text-sunset-ocean"><ReceiptText size={22}/></div><div className="flex-1 space-y-2"><div className="h-3 w-40 animate-pulse rounded-full bg-sunset-sun-soft"/><div className="h-2.5 w-64 max-w-full animate-pulse rounded-full bg-muted"/></div></div>
        <p className="mt-4 text-[11px] text-muted-foreground">Finding the store, date, and total. Your image is used for extraction only and isn’t kept.</p>
      </section>}
      {receiptError && <div role="alert" className="flex items-start gap-3 rounded-2xl border border-sunset-coral/30 bg-sunset-error-soft px-4 py-3 text-[12px] text-foreground" data-testid="status-receipt-error"><CircleAlert className="mt-0.5 shrink-0 text-sunset-coral" size={17}/><span className="flex-1">{receiptError}</span>{!scan.isPending && <button type="button" onClick={() => fileRef.current?.click()} className="inline-flex shrink-0 items-center gap-1 font-bold text-sunset-ocean" data-testid="button-retry-receipt"><RotateCcw size={13}/> Try again</button>}</div>}

      {receiptDraft && <section className="overflow-hidden rounded-[26px] border border-sunset-ocean/25 bg-card shadow-sm" data-testid="panel-receipt-review">
        <div className="flex flex-col justify-between gap-3 bg-sunset-success-soft px-5 py-4 sm:flex-row sm:items-center">
          <div className="flex items-center gap-3"><span className="grid h-10 w-10 place-items-center rounded-[14px] bg-sunset-ocean text-white"><ReceiptText size={19}/></span><div><h2 className="serif text-[20px] leading-tight">Let’s check the slip</h2><p className="mt-1 text-[10px] text-muted-foreground">Give these details a once-over before the trip joins your shared record.</p></div></div>
          <button type="button" onClick={clearReceipt} className="self-start rounded-full p-2 text-muted-foreground hover:bg-card sm:self-auto" aria-label="Close receipt review" data-testid="button-close-receipt-review"><X size={16}/></button>
        </div>
        <Form {...receiptForm}><form onSubmit={saveReceipt} className="space-y-4 p-5">
          <div className="grid gap-3 sm:grid-cols-3">
            <label className="block text-[10px] font-bold uppercase tracking-[.13em] text-muted-foreground">Store<input maxLength={100} {...receiptForm.register('store', { required: 'Add the store name.' })} placeholder="Where was this?" className="field mt-1.5 h-11 text-[13px] normal-case tracking-normal" data-testid="input-receipt-store"/>{receiptForm.formState.errors.store && <span className="mt-1 block text-[10px] text-destructive">{receiptForm.formState.errors.store.message}</span>}</label>
            <label className="block text-[10px] font-bold uppercase tracking-[.13em] text-muted-foreground">Trip date<input type="date" {...receiptForm.register('purchaseDate', { required: 'Add the trip date.' })} className="field mt-1.5 h-11 text-[13px] normal-case tracking-normal" data-testid="input-receipt-date"/>{receiptForm.formState.errors.purchaseDate && <span className="mt-1 block text-[10px] text-destructive">{receiptForm.formState.errors.purchaseDate.message}</span>}</label>
            <label className="block text-[10px] font-bold uppercase tracking-[.13em] text-muted-foreground">Receipt total<div className="relative mt-1.5"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm font-semibold text-muted-foreground">$</span><input type="number" min="0" step="0.01" {...receiptForm.register('total', { required: 'Add the receipt total.', validate: value => Number.isFinite(Number(value)) && Number(value) >= 0 || 'Enter a non-negative amount.' })} placeholder="0.00" className="field h-11 pl-7 text-[14px] font-bold" data-testid="input-receipt-total"/></div>{receiptForm.formState.errors.total && <span className="mt-1 block text-[10px] text-destructive">{receiptForm.formState.errors.total.message}</span>}</label>
          </div>
          {missingReceiptDetails && <p className="rounded-xl bg-sunset-sun-soft px-3 py-2 text-[11px] leading-relaxed text-foreground" data-testid="notice-receipt-fields-missing">A few details were hard to read. Please check the {missingReceiptDetails} before saving.</p>}
          <label className="block max-w-xl text-[10px] font-bold uppercase tracking-[.13em] text-muted-foreground">Match an estimate <span className="font-normal normal-case tracking-normal">(optional)</span><div className="relative mt-1.5"><select value={receiptReplaceId} onChange={(event) => setReceiptReplaceId(event.target.value)} className="field h-11 appearance-none pr-9 text-[12px] normal-case tracking-normal" data-testid="select-receipt-estimate"><option value="">Save as a new trip</option>{estimatedPurchases.map((purchase) => <option key={purchase.id} value={purchase.id}>{labelDate(purchase.purchasedAt)} · {storeLabel(purchase)} · estimate {money(purchase.estimatedTotal)}</option>)}</select><ChevronDown className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" size={15}/></div></label>
          {receiptReplaceId && <p className="rounded-xl bg-sunset-sun-soft px-3 py-2 text-[11px] leading-relaxed text-foreground" data-testid="text-estimate-replacement-note">This receipt will update the selected trip, not add a second charge.</p>}
          <div className="flex flex-col-reverse justify-between gap-3 border-t border-border/60 pt-4 sm:flex-row sm:items-center"><p className="text-[10px] text-muted-foreground">Only the details you save become part of your household history.</p><button type="submit" className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-sunset-ocean px-5 text-[12px] font-bold text-white transition hover:-translate-y-0.5" data-testid="button-save-receipt"><Check size={15}/> Save actual total</button></div>
        </form></Form>
      </section>}

      {manualOpen && <section className="rounded-[25px] border border-sunset-sun/60 bg-card p-5 shadow-sm" data-testid="panel-manual-trip">
        <div className="mb-4 flex items-start justify-between gap-3"><div><p className="text-[9px] font-extrabold uppercase tracking-[.18em] text-sunset-ocean">No paper trail? All good.</p><h2 className="serif mt-1 text-[22px]">Add a note to the ledger</h2></div><button type="button" onClick={closeManual} aria-label="Close manual trip form" className="rounded-full p-2 text-muted-foreground hover:bg-muted" data-testid="button-close-manual-trip"><X size={15}/></button></div>
        <Form {...manualForm}><form onSubmit={saveManual} className="grid gap-3 sm:grid-cols-2 lg:grid-cols-[1.2fr_1fr_1fr_1.4fr_auto] lg:items-end">
          <label className="text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground">Store<input maxLength={100} {...manualForm.register('store', { required: 'Add the store name.' })} className="field mt-1.5 h-10 text-[12px] normal-case tracking-normal" data-testid="input-manual-store"/>{manualForm.formState.errors.store && <span className="mt-1 block text-[10px] text-destructive">{manualForm.formState.errors.store.message}</span>}</label>
          <label className="text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground">Date<input type="date" {...manualForm.register('purchaseDate', { required: 'Add the trip date.' })} className="field mt-1.5 h-10 text-[12px] normal-case tracking-normal" data-testid="input-manual-date"/>{manualForm.formState.errors.purchaseDate && <span className="mt-1 block text-[10px] text-destructive">{manualForm.formState.errors.purchaseDate.message}</span>}</label>
          <label className="text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground">Total paid<div className="relative mt-1.5"><span className="absolute left-3 top-1/2 -translate-y-1/2 text-sm">$</span><input type="number" min="0" step="0.01" {...manualForm.register('total', { required: 'Add the amount paid.', validate: value => Number.isFinite(Number(value)) && Number(value) >= 0 || 'Enter a non-negative amount.' })} placeholder="0.00" className="field h-10 pl-7 text-[12px] normal-case tracking-normal" data-testid="input-manual-total"/></div>{manualForm.formState.errors.total && <span className="mt-1 block text-[10px] text-destructive">{manualForm.formState.errors.total.message}</span>}</label>
          <label className="text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground sm:col-span-2 lg:col-span-1">Little note, if useful<input maxLength={120} {...manualForm.register('note')} placeholder="Stock-up run, bakery stop…" className="field mt-1.5 h-10 text-[12px] normal-case tracking-normal" data-testid="input-manual-note"/></label>
          {estimatedPurchases.length > 0 && <label className="text-[10px] font-bold uppercase tracking-[.12em] text-muted-foreground sm:col-span-2 lg:col-span-5">Update an estimate <span className="font-normal normal-case tracking-normal">(optional, avoids counting one trip twice)</span><select value={manualReplaceId} onChange={(event) => setManualReplaceId(event.target.value)} className="field mt-1.5 h-10 text-[12px] normal-case tracking-normal" data-testid="select-manual-estimate"><option value="">Save as a new trip</option>{estimatedPurchases.map((purchase) => <option key={purchase.id} value={purchase.id}>{labelDate(purchase.purchasedAt)} · {storeLabel(purchase)} · estimate {money(purchase.estimatedTotal)}</option>)}</select></label>}
          <button type="submit" className="inline-flex h-10 items-center justify-center gap-2 rounded-full bg-primary px-4 text-[11px] font-bold text-primary-foreground sm:col-span-2 lg:col-span-1" data-testid="button-save-manual-trip"><Check size={14}/>{manualReplaceId ? 'Update estimate' : 'Add trip'}</button>
        </form></Form>
      </section>}

      <section className="relative overflow-hidden rounded-[30px] border-2 border-sunset-ocean bg-sunset-denim px-5 py-6 text-sunset-cream shadow-lg sm:px-8 sm:py-8" data-testid="card-weekly-budget">
        <div aria-hidden="true" className="pointer-events-none absolute -right-14 -top-20 h-56 w-56 rounded-full border-[28px] border-white/[.055]"/>
        <div className="relative grid gap-8 lg:grid-cols-[1.05fr_.95fr] lg:items-center">
          <div>
            <div className="flex items-center gap-2 text-[10px] font-bold uppercase tracking-[.19em] text-sunset-sun"><Sparkles size={14}/> This week’s grocery quest</div>
            <div className="mt-4 flex flex-wrap items-end gap-x-3 gap-y-1"><p className="serif text-[52px] leading-none tracking-[-.04em] tabular-nums" data-testid="text-week-spend">{money(weekTotal)}</p><p className="pb-1 text-[12px] text-sunset-cream/60">of {money(budget)} set aside</p></div>
            <p className="mt-3 text-[12px] text-sunset-cream/75" data-testid="text-budget-message">{overBudget ? 'A bigger shop this week. No scolding—just a clear number for next time.' : weekTotal === 0 ? 'The page is still blank. Add a trip when you’re ready.' : `${money(remaining)} left in the basket for the rest of the week.`}</p>
            <div className="mt-5" role="progressbar" aria-label="Weekly grocery budget used" aria-valuemin={0} aria-valuemax={budget || 1} aria-valuenow={Math.min(weekTotal, budget)} data-testid="progress-weekly-budget">
              <div className="relative h-6 overflow-hidden rounded-full border border-white/15 bg-white/10 p-[3px]"><div className={`h-full rounded-full transition-[width] duration-700 ${overBudget ? 'bg-sunset-salmon' : 'bg-sunset-sun'}`} style={{ width: `${progress}%` }}/><span className="absolute left-[25%] top-0 h-full border-l border-white/20"/><span className="absolute left-1/2 top-0 h-full border-l border-white/20"/><span className="absolute left-[75%] top-0 h-full border-l border-white/20"/></div>
              <div className="mt-2 flex justify-between text-[9px] font-semibold text-sunset-cream/45"><span>Start</span><span>Halfway</span><span>Home stretch</span><span>Budget</span></div>
            </div>
            <div className="mt-5 flex flex-wrap gap-2 text-[10px] font-semibold"><span className="inline-flex items-center gap-1.5 rounded-full bg-white/10 px-3 py-1.5"><span className="h-2 w-2 rounded-full bg-sunset-sun"/>{money(actualWeekTotal)} actual</span>{estimateWeekTotal > 0 && <span className="inline-flex items-center gap-1.5 rounded-full border border-dashed border-white/25 px-3 py-1.5 text-sunset-cream/75"><span className="h-2 w-2 rounded-full border border-sunset-sun"/>{money(estimateWeekTotal)} estimated</span>}</div>
          </div>
          <div className="rounded-[23px] border border-white/10 bg-white/[.05] px-4 pb-3 pt-4 sm:px-5">
            <div className="mb-5 flex items-center justify-between"><div><p className="serif text-[18px]">Seven little days</p><p className="mt-0.5 text-[9px] text-sunset-cream/55">A week’s worth of shopping, at a glance</p></div><span className="rounded-full bg-white/10 px-2.5 py-1 text-[9px] font-bold uppercase tracking-wider text-sunset-cream/70">Mon–Sun</span></div>
            <div className="flex h-[115px] items-end justify-between gap-2" data-testid="chart-weekly-spend">
              {dailyBars.map((bar) => <div key={bar.key} className="flex h-full min-w-0 flex-1 flex-col items-center justify-end gap-2" data-testid={`bar-spend-${bar.key}`}><span className="text-[9px] font-semibold tabular-nums text-sunset-cream/70">{bar.spent > 0 ? money(bar.spent) : ''}</span><div className={`flex w-full max-w-[26px] items-end overflow-hidden rounded-t-[8px] rounded-b-[3px] ${bar.future ? 'bg-white/[.08]' : 'bg-white/[.12]'}`} style={{ height: '76px' }}><div className={`w-full rounded-t-[8px] transition-[height] duration-500 ${bar.spent ? (bar.key === today ? 'bg-sunset-salmon' : 'bg-sunset-sun') : 'bg-white/15'}`} style={{ height: `${bar.height}%` }}/></div><span className={`text-[9px] ${bar.key === today ? 'font-bold text-sunset-salmon' : 'text-sunset-cream/50'}`}>{bar.day}</span></div>)}
            </div>
          </div>
        </div>
      </section>

      <section className="grid gap-4 md:grid-cols-[.9fr_1.1fr]" aria-label="Spending totals">
        <div className="relative flex items-center gap-4 overflow-hidden rounded-[23px] border border-sunset-sun/60 bg-card px-5 py-4" data-testid="card-all-time-spend"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-[16px] bg-sunset-sun-soft text-sunset-ocean"><ReceiptText size={19}/></span><div className="min-w-0"><p className="text-[9px] font-extrabold uppercase tracking-[.17em] text-muted-foreground">All trips recorded</p><p className="serif mt-0.5 text-[25px] tabular-nums" data-testid="text-total-recorded">{money(totalRecorded)}</p></div><div className="ml-auto border-l border-border pl-4 text-right"><p className="text-[9px] text-muted-foreground">actual totals</p><p className="mt-1 text-[12px] font-bold tabular-nums text-sunset-ocean" data-testid="text-actual-recorded">{money(actualRecorded)}</p></div></div>
        <div className="flex items-center gap-4 rounded-[23px] border border-sunset-sun/60 bg-card px-5 py-4" data-testid="card-usual-store"><span className="grid h-11 w-11 shrink-0 place-items-center rounded-[16px] bg-sunset-coral-soft text-sunset-coral"><Clock3 size={19}/></span><div className="min-w-0"><p className="text-[9px] font-extrabold uppercase tracking-[.17em] text-muted-foreground">Your usual stop</p><p className="serif mt-0.5 truncate text-[19px]" data-testid="text-usual-store">{usualStore || 'No usual store yet'}</p></div><p className="ml-auto max-w-[145px] text-right text-[10px] leading-relaxed text-muted-foreground">Estimates are handy placeholders; receipts fill in the edges.</p></div>
      </section>

      <section aria-labelledby="purchase-history-title">
        <div className="mb-3 flex flex-wrap items-end justify-between gap-3"><div><p className="text-[9px] font-extrabold uppercase tracking-[.18em] text-sunset-ocean">The household ledger</p><h2 id="purchase-history-title" className="serif mt-1 text-[26px]">Shared purchase history</h2></div><p className="text-[10px] text-muted-foreground" data-testid="text-history-count">{purchases.length} {purchases.length === 1 ? 'trip' : 'trips'} · actuals and estimates clearly marked</p></div>
        {history.length === 0 ? <div className="relative overflow-hidden rounded-[26px] border-2 border-dashed border-sunset-ocean/35 bg-card px-6 py-9 text-center" data-testid="empty-purchase-history"><span className="mx-auto grid h-14 w-14 place-items-center rounded-[20px] bg-sunset-sun-soft text-sunset-ocean"><ReceiptText size={25}/></span><h3 className="serif mt-4 text-[23px]">Every good ledger starts somewhere.</h3><p className="mx-auto mt-2 max-w-md text-[12px] leading-relaxed text-muted-foreground">Add your last receipt or jot down a trip from memory. Estimates and paid totals stay easy to tell apart.</p><div className="mt-5 flex flex-wrap justify-center gap-2"><button type="button" onClick={openManual} className="rounded-full bg-sunset-sun-soft px-4 py-2 text-[11px] font-bold text-foreground hover:bg-sunset-sun" data-testid="button-empty-add-trip">Add a trip</button><button type="button" onClick={openFilePicker} className="rounded-full border border-border px-4 py-2 text-[11px] font-bold text-foreground hover:bg-muted" data-testid="button-empty-scan-receipt">Scan a receipt</button></div></div> : <div className="relative space-y-2.5 before:absolute before:bottom-4 before:left-[19px] before:top-4 before:border-l-2 before:border-dashed before:border-sunset-sun/70 sm:before:left-[23px]" data-testid="list-purchase-history">
          {history.map((purchase, index) => {
            const actual = purchase.actualTotal !== undefined;
            const amount = actual ? purchase.actualTotal! : purchase.estimatedTotal;
            const sourceLabel = actual ? (purchase.source === 'manual' ? 'Manual total' : purchase.source === 'receipt' ? 'Receipt checked' : 'Actual total') : 'Estimate';
             return <article key={purchase.id} className="group relative flex flex-col gap-3 rounded-[21px] border border-sunset-sun/55 bg-card px-4 py-4 transition duration-200 hover:-translate-y-0.5 hover:border-sunset-sun hover:shadow-md sm:flex-row sm:items-center sm:px-5" data-testid={`row-purchase-${purchase.id}`}>
               <div className="flex items-center gap-3 sm:w-[190px]"><span className={`relative z-[1] grid h-10 w-10 shrink-0 place-items-center rounded-[14px] border-[3px] border-card ${actual ? 'bg-sunset-success-soft text-sunset-ocean' : 'bg-sunset-sun-soft text-sunset-coral'}`}>{actual ? <Check size={18}/> : <Clock3 size={17}/>}</span><div><p className="text-[11px] font-bold">{labelDate(purchase.purchasedAt)}</p><p className="mt-0.5 text-[9px] text-muted-foreground">{storeLabel(purchase)}</p></div></div>
              <div className="min-w-0 flex-1 sm:border-l sm:border-border sm:pl-4"><div className="flex flex-wrap items-center gap-2"><span className={`rounded-full px-2.5 py-1 text-[9px] font-bold ${actual ? 'bg-sunset-success-soft text-sunset-ocean' : 'border border-dashed border-sunset-salmon/55 text-warning'}`}>{sourceLabel}</span>{purchase.source === 'weekly-list' && <span className="text-[9px] text-muted-foreground">From weekly list</span>}{purchase.source === 'manual' && <span className="text-[9px] text-muted-foreground">Added by hand</span>}</div><p className="mt-1.5 truncate text-[10px] text-muted-foreground">{purchase.note || (purchase.items.length ? purchase.items.slice(0, 4).map((item) => item.name).join(' · ') : actual ? 'Household grocery trip' : 'Planned basket, awaiting a receipt')}</p></div>
              <div className="flex items-center justify-between border-t border-border/70 pt-2 sm:min-w-[120px] sm:justify-end sm:border-0 sm:pt-0"><span className="text-[9px] text-muted-foreground sm:hidden">{sourceLabel}</span><div className="text-right"><p className="text-[16px] font-bold tabular-nums" data-testid={`text-purchase-total-${purchase.id}`}>{money(amount)}</p>{!actual && <p className="text-[9px] text-warning">not final yet</p>}</div>{index === 0 && <span className="sr-only">Most recent purchase</span>}</div>
            </article>;
          })}
        </div>}
        {history.length > 0 && estimatedPurchases.length > 0 && <div className="mt-3 flex items-start gap-2 rounded-2xl bg-sunset-sun-soft/70 px-4 py-3 text-[10px] leading-relaxed text-foreground" data-testid="notice-estimates"><ArrowDownRight className="mt-0.5 shrink-0 text-sunset-coral" size={15}/><p><strong>{estimatedPurchases.length} estimate{estimatedPurchases.length === 1 ? '' : 's'} still in pencil.</strong> Match a receipt to swap in the paid total, without counting that trip twice.</p></div>}
        {history.length > 0 && estimatedPurchases.length === 0 && <div className="mt-3 flex items-center gap-2 rounded-2xl bg-sunset-success-soft px-4 py-3 text-[10px] font-semibold text-sunset-ocean" data-testid="notice-all-actual"><ArrowUpRight size={15}/> Every trip has a paid total. Nicely kept.</div>}
      </section>
      <p className="flex items-center justify-center gap-1.5 pb-2 text-center text-[9px] text-muted-foreground"><Upload size={12}/> Receipt photos are sent only for extraction. Cartucopia doesn’t retain the image.</p>
    </div>
  );
}
