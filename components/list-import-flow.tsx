'use client';

import { useMemo, useState } from 'react';
import { ArrowLeft, Check, ClipboardPaste, ListPlus, Trash2 } from 'lucide-react';
import { BottomSheet } from '@/components/bottom-sheet';
import type { PantryCategory } from '@/lib/food-history';
import { itemKeyFor, parseListLine, parseListText, quantityLabel } from '@/lib/list-import';

export type ListImportTarget = 'groceries' | 'pantry';

export type ListImportResultRow = {
  name: string;
  /** Display quantity, e.g. "2 lb"; empty when the paste didn't say. */
  quantity: string;
  amount: number | null;
  unit: string;
  category: PantryCategory;
  /** Id of the grocery or pantry item this row adds to. */
  mergeWithId?: string;
};

type ExistingItem = { id: string; name: string };

type EditableRow = { id: string; name: string; quantity: string; category: PantryCategory; mergedLines: number };

const CATEGORIES: PantryCategory[] = ['Produce', 'Dairy', 'Protein', 'Bakery', 'Pantry', 'Household', 'Other'];

const SAMPLE = '- 2 lbs chicken thighs\n- milk x2\n- bananas\n- [ ] paper towels';

export function ListImportFlow({
  initialText = '',
  initialTarget = 'groceries',
  groceries,
  pantry,
  onClose,
  onSave,
  stores = [],
}: {
  initialText?: string;
  initialTarget?: ListImportTarget;
  groceries: ExistingItem[];
  pantry: ExistingItem[];
  onClose: () => void;
  /** '' sorts each item by store job (main or household); a store name puts the whole list there. */
  onSave: (target: ListImportTarget, rows: ListImportResultRow[], store: string, neededNow: boolean) => void;
  /** The household's stores, for "which store's list?" */
  stores?: string[];
}) {
  const [store, setStore] = useState('');
  // A pasted list is usually the household's running list; this week's picks come from swiping it.
  const [neededNow, setNeededNow] = useState(false);
  const [text, setText] = useState(initialText);
  const [target, setTarget] = useState<ListImportTarget>(initialTarget);
  const [rows, setRows] = useState<EditableRow[] | null>(() => (initialText.trim() ? toEditable(initialText) : null));
  const [pasteError, setPasteError] = useState('');

  const existingByKey = useMemo(() => {
    const map = new Map<string, ExistingItem>();
    for (const item of target === 'groceries' ? groceries : pantry) {
      const key = itemKeyFor(item.name);
      if (key && !map.has(key)) map.set(key, item);
    }
    return map;
  }, [target, groceries, pantry]);

  const readRows = () => {
    const parsed = toEditable(text);
    if (!parsed.length) {
      setPasteError('We couldn’t spot any items in that. Try one item per line, like “2 lbs chicken”.');
      return;
    }
    setPasteError('');
    setRows(parsed);
  };

  const pasteFromClipboard = async () => {
    try {
      const clip = await navigator.clipboard.readText();
      if (clip.trim()) setText(clip);
      else setPasteError('Your clipboard looks empty. Copy your list first, then try again.');
    } catch {
      setPasteError('Your browser didn’t share the clipboard. Long-press the box below and choose Paste.');
    }
  };

  const updateRow = (id: string, patch: Partial<EditableRow>) => setRows((current) => current?.map((row) => (row.id === id ? { ...row, ...patch } : row)) ?? null);
  const removeRow = (id: string) => setRows((current) => current?.filter((row) => row.id !== id) ?? null);

  const liveRows = (rows ?? []).filter((row) => row.name.trim());
  const mergeCount = liveRows.filter((row) => existingByKey.has(itemKeyFor(row.name))).length;
  const destination = target === 'groceries' ? 'grocery list' : 'pantry';

  const save = () => {
    const seen = new Map<string, ListImportResultRow>();
    for (const row of liveRows) {
      const name = row.name.trim();
      const key = itemKeyFor(name);
      const parsed = row.quantity.trim() ? parseListLine(`${row.quantity.trim()} item`) : null;
      const amount = parsed?.amount ?? null;
      const unit = parsed?.amount !== null && parsed?.amount !== undefined ? parsed.unit : '';
      const quantity = amount !== null ? quantityLabel({ amount, unit }) : row.quantity.trim();
      if (seen.has(key)) continue;
      seen.set(key, { name, quantity, amount, unit, category: row.category, ...(existingByKey.get(key) ? { mergeWithId: existingByKey.get(key)!.id } : {}) });
    }
    onSave(target, [...seen.values()], target === 'groceries' ? store : '', target === 'groceries' && neededNow);
  };

  return <BottomSheet title={rows ? 'Check your list' : 'Paste a list'} onClose={onClose}>
    {!rows ? <div className="space-y-4" data-testid="form-list-paste">
      <p className="text-[13px] leading-relaxed text-muted-foreground">Copied a list from Notes or a text? Drop it here — one item per line or separated by commas. We’ll tidy up bullets and amounts.</p>
      <button type="button" onClick={() => { void pasteFromClipboard(); }} className="flex min-h-11 w-full items-center justify-center gap-2 rounded-full border border-border bg-sunset-sun-soft text-[13px] font-bold text-sunset-denim" data-testid="button-paste-clipboard"><ClipboardPaste size={16}/> Paste from clipboard</button>
      <label className="block text-[11px] font-bold text-foreground">
        Your list
        <textarea value={text} onChange={(event) => { setText(event.target.value); setPasteError(''); }} rows={7} className="field mt-1.5 resize-y bg-card font-mono" placeholder={SAMPLE} data-testid="input-list-paste"/>
      </label>
      {pasteError && <p role="alert" className="rounded-xl bg-error-soft px-3 py-2 text-[11px] font-medium text-destructive" data-testid="status-list-paste-error">{pasteError}</p>}
      <button type="button" onClick={readRows} disabled={!text.trim()} className="bouncy flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-[14px] font-bold text-primary-foreground disabled:opacity-45" data-testid="button-read-list"><ListPlus size={17}/> Tidy it up</button>
    </div> : <div className="space-y-4" data-testid="form-list-review">
      <div role="radiogroup" aria-label="Where should these go?" className="grid grid-cols-2 gap-1 rounded-full bg-muted p-1">
        {(['groceries', 'pantry'] as const).map((option) => <button key={option} type="button" role="radio" aria-checked={target === option} onClick={() => setTarget(option)} className={`min-h-10 rounded-full text-[12px] font-bold transition ${target === option ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground'}`} data-testid={`button-list-target-${option}`}>{option === 'groceries' ? 'Grocery list' : 'Pantry'}</button>)}
      </div>
      {target === 'groceries' && stores.length > 0 && <label className="flex items-center justify-between gap-3 text-[13px] font-semibold">
        Add to
        <select value={store} onChange={(event) => setStore(event.target.value)} className="field h-10 max-w-[220px] bg-card py-0 font-semibold" data-testid="select-list-import-store">
          <option value="">{stores.length > 1 ? 'Sort by store' : stores[0]}</option>
          {stores.length > 1 && stores.map((name) => <option key={name} value={name}>{name} list</option>)}
        </select>
      </label>}
      {target === 'groceries' && stores.length > 1 && !store && <p className="-mt-2 text-[11px] text-muted-foreground">Food goes to your main grocery store, household things to your household store.</p>}
      {target === 'groceries' && <label className="flex items-start gap-3 rounded-2xl bg-muted/60 px-3 py-3 text-[13px] font-semibold">
        <input type="checkbox" checked={neededNow} onChange={(event) => setNeededNow(event.target.checked)} className="mt-0.5 h-5 w-5 shrink-0 accent-[#3E6778]" data-testid="checkbox-list-needed-now"/>
        <span>We need all of these this week<span className="mt-0.5 block text-[11px] font-normal text-muted-foreground">Leave it off to keep them on the store’s list and swipe through what you need.</span></span>
      </label>}
      <p className="text-[12px] text-muted-foreground" data-testid="text-list-summary">
        {liveRows.length} {liveRows.length === 1 ? 'item' : 'items'} for your {destination}{mergeCount > 0 ? ` · ${mergeCount} already there, so we’ll add to ${mergeCount === 1 ? 'it' : 'them'}` : ''}.
      </p>
      <ul className="space-y-2">
        {(rows ?? []).map((row) => {
          const existing = existingByKey.get(itemKeyFor(row.name));
          return <li key={row.id} className={`rounded-2xl border p-3 ${existing ? 'border-sunset-ocean/35 bg-sunset-ocean/5' : 'border-border bg-card'}`} data-testid={`row-list-import-${row.id}`}>
            <div className="flex items-center gap-2">
              <input aria-label="Item" value={row.name} onChange={(event) => updateRow(row.id, { name: event.target.value })} className="field min-w-0 flex-1 bg-card py-2 text-[13px] font-semibold" data-testid={`input-list-name-${row.id}`}/>
              <input aria-label={`Amount for ${row.name}`} value={row.quantity} onChange={(event) => updateRow(row.id, { quantity: event.target.value })} placeholder="Qty" className="field w-[76px] bg-card py-2" data-testid={`input-list-qty-${row.id}`}/>
              <button type="button" onClick={() => removeRow(row.id)} aria-label={`Remove ${row.name}`} className="grid h-9 w-9 shrink-0 place-items-center rounded-full text-muted-foreground hover:bg-muted hover:text-destructive" data-testid={`button-list-remove-${row.id}`}><Trash2 size={14}/></button>
            </div>
            <div className="mt-2 flex flex-wrap items-center gap-2">
              <select aria-label={`Shelf for ${row.name}`} value={row.category} onChange={(event) => updateRow(row.id, { category: event.target.value as PantryCategory })} className="rounded-full border border-border bg-background px-2.5 py-1 text-[10px] font-semibold text-muted-foreground" data-testid={`select-list-category-${row.id}`}>
                {CATEGORIES.map((category) => <option key={category} value={category}>{category}</option>)}
              </select>
              {existing ? <span className="rounded-full bg-sunset-ocean/10 px-2 py-1 text-[10px] font-bold text-sunset-ocean" data-testid={`status-list-merge-${row.id}`}>Adds to “{existing.name}”</span> : <span className="rounded-full bg-sunset-sun-soft px-2 py-1 text-[10px] font-bold text-sunset-denim">New</span>}
              {row.mergedLines > 1 && <span className="text-[10px] text-muted-foreground">Listed {row.mergedLines}×, combined</span>}
            </div>
          </li>;
        })}
      </ul>
      {liveRows.length === 0 && <p className="rounded-xl bg-muted px-3 py-2 text-[11px] text-muted-foreground">Everything’s been removed. Go back to paste something else.</p>}
      <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-between">
        <button type="button" onClick={() => setRows(null)} className="flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-[12px] font-bold text-muted-foreground hover:bg-muted" data-testid="button-list-back"><ArrowLeft size={15}/> Edit the paste</button>
        <button type="button" onClick={save} disabled={!liveRows.length} className="bouncy flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-6 text-[13px] font-bold text-primary-foreground disabled:opacity-45" data-testid="button-save-list-import"><Check size={16}/> Add {liveRows.length} to {target === 'groceries' ? 'the list' : 'the pantry'}</button>
      </div>
    </div>}
  </BottomSheet>;
}

function toEditable(text: string): EditableRow[] {
  return parseListText(text).map((row, index) => ({
    id: `paste-${index}-${row.key.replace(/\s+/g, '-')}`,
    name: row.name,
    quantity: quantityLabel(row),
    category: row.category,
    mergedLines: row.mergedLines,
  }));
}
