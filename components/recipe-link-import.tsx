'use client';

import { mealPhotoSrc } from '@/components/meal-photo-field';
import { useEffect, useState } from 'react';
import { useImportRecipeLink } from '@/lib/api/client';
import type { RecipeLinkImport } from '@/lib/api/client';
import { ArrowLeft, Check, ChevronDown, ClipboardPaste, ExternalLink, Link2, LoaderCircle } from 'lucide-react';
import { BottomSheet } from '@/components/bottom-sheet';
import type { Meal, MealCategory, MealSource } from '@/lib/meal-types';

const categories: { value: MealCategory; label: string }[] = [
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'entree', label: 'Main dish' },
  { value: 'soup', label: 'Soup' },
  { value: 'side', label: 'Side' },
  { value: 'snack', label: 'Snack' },
];

const PLATFORM_LABEL: Record<NonNullable<MealSource['platform']>, string> = {
  tiktok: 'TikTok', instagram: 'Instagram', youtube: 'YouTube', web: 'the web',
};

type Draft = {
  title: string;
  category: MealCategory;
  description: string;
  ingredientsText: string;
  instructionsText: string;
  prepText: string;
};

const emptyDraft: Draft = { title: '', category: 'entree', description: '', ingredientsText: '', instructionsText: '', prepText: '' };

function errorText(error: unknown): string {
  const data = (error as { data?: { error?: unknown } } | null)?.data;
  if (data && typeof data.error === 'string') return data.error;
  return 'We couldn’t open that link just now. Check your connection and try again.';
}

const lines = (value: string) => value.split('\n').map((line) => line.trim()).filter(Boolean);

export function RecipeLinkImportFlow({ initialUrl = '', onClose, onSave }: {
  initialUrl?: string;
  onClose: () => void;
  onSave: (meal: Omit<Meal, 'id'>) => void;
}) {
  const [url, setUrl] = useState(initialUrl);
  const [result, setResult] = useState<RecipeLinkImport | null>(null);
  const [draft, setDraft] = useState<Draft>(emptyDraft);
  const [error, setError] = useState('');
  const [titleError, setTitleError] = useState('');
  const importLink = useImportRecipeLink();

  const read = (link = url) => {
    if (!link.trim()) return;
    setError('');
    importLink.mutate({ data: { url: link.trim() } }, {
      onSuccess: (found) => {
        setResult(found);
        setDraft({
          title: found.title,
          category: found.category,
          description: found.description,
          ingredientsText: found.ingredients.join('\n'),
          instructionsText: found.instructions.join('\n'),
          prepText: found.prepMinutes ? String(found.prepMinutes) : '',
        });
      },
      onError: (requestError) => setError(errorText(requestError)),
    });
  };

  // A link shared into the app starts reading straight away.
  useEffect(() => {
    if (initialUrl.trim()) read(initialUrl);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const pasteFromClipboard = async () => {
    try {
      const clip = (await navigator.clipboard.readText()).trim();
      const link = clip.match(/https?:\/\/\S+/i)?.[0] ?? clip;
      if (link) setUrl(link);
    } catch {
      setError('Your browser didn’t share the clipboard. Long-press the box and choose Paste.');
    }
  };

  const prepMinutes = draft.prepText.trim() ? Number(draft.prepText) : undefined;
  const prepInvalid = prepMinutes !== undefined && (!Number.isInteger(prepMinutes) || prepMinutes < 1 || prepMinutes > 600);
  const ingredients = lines(draft.ingredientsText);
  const instructions = lines(draft.instructionsText);

  const save = () => {
    if (!result) return;
    if (!draft.title.trim()) {
      setTitleError('Give this recipe a name before saving.');
      return;
    }
    if (prepInvalid) return;
    const source: MealSource = {
      url: result.sourceUrl,
      platform: result.platform,
      ...(result.siteName ? { siteName: result.siteName } : {}),
      ...(result.creatorName ? { creatorName: result.creatorName } : {}),
      ...(result.creatorHandle ? { creatorHandle: result.creatorHandle } : {}),
    };
    onSave({
      name: draft.title.trim(),
      category: draft.category,
      description: draft.description.trim() || `Saved from ${creditName(source)}.`,
      ingredients,
      instructions,
      prepMinutes: prepMinutes ?? 20,
      ...(result.imageUrl ? { imageUrl: result.imageUrl } : {}),
      source,
    });
  };

  const field = (key: keyof Draft) => ({
    value: draft[key],
    onChange: (event: { target: { value: string } }) => setDraft({ ...draft, [key]: event.target.value }),
  });

  return <BottomSheet title={result ? (result.status === 'complete' ? 'Give it a quick look' : 'Let’s finish this one') : 'Paste a recipe link'} onClose={onClose}>
    {!result ? <div className="space-y-4" data-testid="form-recipe-link">
      <p className="text-[13px] leading-relaxed text-muted-foreground">A recipe site, TikTok, Instagram or YouTube link works. We’ll read the written recipe or caption — we never download the video.</p>
      <label className="block text-[11px] font-bold text-foreground">
        Recipe link
        <span className="relative mt-1.5 block">
          <Link2 size={15} className="pointer-events-none absolute left-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true"/>
          <input value={url} onChange={(event) => { setUrl(event.target.value); setError(''); }} onKeyDown={(event) => { if (event.key === 'Enter') read(); }} type="url" inputMode="url" autoComplete="off" placeholder="https://…" className="field bg-card pl-9" data-testid="input-recipe-link"/>
        </span>
      </label>
      <button type="button" onClick={() => { void pasteFromClipboard(); }} className="flex min-h-10 w-full items-center justify-center gap-2 rounded-full border border-border bg-sunset-sun-soft text-[12px] font-bold text-sunset-denim" data-testid="button-paste-recipe-link"><ClipboardPaste size={15}/> Paste from clipboard</button>
      {error && <p role="alert" className="rounded-xl bg-error-soft px-3 py-2 text-[11px] font-medium text-destructive" data-testid="status-recipe-link-error">{error}</p>}
      {importLink.isPending && <p role="status" className="flex items-center justify-center gap-2 text-[12px] text-muted-foreground" data-testid="status-recipe-link-reading"><LoaderCircle size={15} className="animate-spin"/> Reading the recipe… this takes a few seconds.</p>}
      <button type="button" onClick={() => read()} disabled={!url.trim() || importLink.isPending} className="bouncy flex min-h-12 w-full items-center justify-center gap-2 rounded-full bg-primary text-[14px] font-bold text-primary-foreground disabled:opacity-45" data-testid="button-read-recipe-link">{importLink.isPending ? 'Reading…' : 'Bring it in'}</button>
    </div> : <div className="space-y-4" data-testid="form-recipe-link-review">
      {result.status !== 'complete' && <div role="status" className="rounded-2xl border border-secondary/50 bg-warning-soft px-4 py-3" data-testid={`status-recipe-link-${result.status}`}>
        <p className="text-[12px] font-bold text-warning">{result.status === 'unreadable' ? 'No written recipe to bring in.' : 'We found part of it.'}</p>
        <p className="mt-1 text-[11px] leading-relaxed text-warning">{result.message ?? 'Fill in what’s missing before saving.'} {result.status === 'unreadable' ? 'The link is attached, so you can type the recipe in while you watch.' : ''}</p>
      </div>}
      <a href={result.sourceUrl} target="_blank" rel="noopener noreferrer" className="flex items-center gap-2 rounded-2xl bg-muted px-3 py-2 text-[11px] font-semibold text-sunset-ocean" data-testid="link-recipe-link-source">
        <ExternalLink size={13}/><span className="truncate">{creditLine(result)}</span>
      </a>
      {result.imageUrl ? <img src={mealPhotoSrc(result.imageUrl)} alt="" className="h-32 w-full rounded-2xl object-cover" data-testid="img-recipe-link-photo"/> : result.imageSourceUrl ? <a href={result.imageSourceUrl} target="_blank" rel="noopener noreferrer" className="block text-[10px] text-muted-foreground underline underline-offset-2" data-testid="link-recipe-link-photo">See the original photo</a> : null}
      <div className="grid gap-3 sm:grid-cols-[1fr_150px]">
        <label className="block text-[11px] font-bold text-foreground">Recipe name
          <input {...field('title')} onInput={() => setTitleError('')} maxLength={120} className="field mt-1.5 bg-card" placeholder="A name for this one" data-testid="input-link-recipe-title"/>
          {titleError && <span role="alert" className="mt-1 block text-[11px] font-medium text-destructive">{titleError}</span>}
        </label>
        <label className="block text-[11px] font-bold text-foreground">Kind of dish
          <span className="relative mt-1.5 block">
            <select value={draft.category} onChange={(event) => setDraft({ ...draft, category: event.target.value as MealCategory })} className="field appearance-none bg-card pr-9" data-testid="select-link-recipe-category">
              {categories.map((item) => <option key={item.value} value={item.value}>{item.label}</option>)}
            </select>
            <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true"/>
          </span>
        </label>
      </div>
      <label className="block text-[11px] font-bold text-foreground">A short note
        <textarea {...field('description')} rows={2} maxLength={500} className="field mt-1.5 resize-y bg-card" placeholder="What makes this one worth making?" data-testid="input-link-recipe-description"/>
      </label>
      <label className="block text-[11px] font-bold text-foreground">Ingredients <span className="font-normal text-muted-foreground">one per line</span>
        <textarea {...field('ingredientsText')} rows={5} className={`field mt-1.5 resize-y bg-card ${ingredients.length ? '' : 'border-secondary bg-warning-soft/60'}`} placeholder={'8 oz spaghetti\n4 cloves garlic'} data-testid="input-link-recipe-ingredients"/>
      </label>
      <label className="block text-[11px] font-bold text-foreground">Directions <span className="font-normal text-muted-foreground">one step per line</span>
        <textarea {...field('instructionsText')} rows={5} className={`field mt-1.5 resize-y bg-card ${instructions.length ? '' : 'border-secondary bg-warning-soft/60'}`} placeholder={'Cook the pasta.\nStir the garlic into the butter.'} data-testid="input-link-recipe-instructions"/>
      </label>
      <label className="block max-w-[200px] text-[11px] font-bold text-foreground">Prep time <span className="font-normal text-muted-foreground">minutes</span>
        <input {...field('prepText')} type="number" min={1} max={600} inputMode="numeric" aria-invalid={prepInvalid} className="field mt-1.5 bg-card" placeholder="For example, 25" data-testid="input-link-recipe-prep"/>
      </label>
      {prepInvalid && <p role="alert" className="text-[11px] text-destructive">Prep time should be a whole number from 1 to 600, or left blank.</p>}
      <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-between">
        <button type="button" onClick={() => { setResult(null); setDraft(emptyDraft); }} className="flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-[12px] font-bold text-muted-foreground hover:bg-muted" data-testid="button-recipe-link-back"><ArrowLeft size={15}/> Try another link</button>
        <button type="button" onClick={save} disabled={!draft.title.trim() || prepInvalid} className="bouncy flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-6 text-[13px] font-bold text-primary-foreground disabled:opacity-45" data-testid="button-save-link-recipe"><Check size={16}/> Save to my recipes</button>
      </div>
    </div>}
  </BottomSheet>;
}

export function creditName(source: MealSource): string {
  if (source.creatorHandle) return `@${source.creatorHandle}`;
  if (source.creatorName) return source.creatorName;
  if (source.siteName) return source.siteName;
  try {
    return new URL(source.url).hostname.replace(/^www\./, '');
  } catch {
    return 'the original';
  }
}

function creditLine(result: RecipeLinkImport): string {
  const who = creditName({ url: result.sourceUrl, platform: result.platform, siteName: result.siteName, creatorName: result.creatorName, creatorHandle: result.creatorHandle });
  return result.platform === 'web' ? `From ${who}` : `By ${who} on ${PLATFORM_LABEL[result.platform]}`;
}

/** "Recipe by @creator · View original" — used on meal cards, details and swipe cards. */
export function RecipeSourceCredit({ source, testId, className = '' }: { source: MealSource; testId?: string; className?: string }) {
  return <p className={`flex flex-wrap items-center gap-x-1 text-[10px] font-semibold text-primary ${className}`} data-testid={testId}>
    <span>Recipe by {creditName(source)}</span>
    <span aria-hidden="true">·</span>
    <a href={source.url} target="_blank" rel="noopener noreferrer" onClick={(event) => event.stopPropagation()} onPointerDown={(event) => event.stopPropagation()} className="inline-flex items-center gap-0.5 text-sunset-ocean underline decoration-sunset-ocean/30 underline-offset-2">View original<ExternalLink size={10}/></a>
  </p>;
}
