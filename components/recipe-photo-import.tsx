'use client';

import { useEffect, useRef, useState } from 'react';
import { useForm } from 'react-hook-form';
import { useExtractRecipePhoto } from '@/lib/api/client';
import type { RecipePhotoExtraction } from '@/lib/api/client';
import { Camera, Check, ChevronDown, ImagePlus, LoaderCircle, RotateCcw, X } from 'lucide-react';
import { Form } from '@/components/ui/form';
import { useScrollLock } from '@/lib/viewport';
import { BodyPortal } from '@/components/body-portal';
import { useSheetDrag } from '@/lib/sheet-drag';
import { friendlyApiError } from '@/lib/api-error';

type RecipePhotoImportFlowProps = {
  onClose: () => void;
  onSave: (recipe: RecipePhotoExtraction) => void;
};

type RecipeFormValues = {
  title: string;
  category: RecipePhotoExtraction['category'];
  description: string;
  ingredientsText: string;
  instructionsText: string;
  prepMinutesText: string;
};

const categories: { value: RecipePhotoExtraction['category']; label: string }[] = [
  { value: 'breakfast', label: 'Breakfast' },
  { value: 'entree', label: 'Main dish' },
  { value: 'soup', label: 'Soup' },
  { value: 'side', label: 'Side' },
  { value: 'snack', label: 'Snack' },
];

const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maxBase64Length = 4_500_000;

function errorMessage(error: unknown) {
  return friendlyApiError(error, 'We couldn’t read that recipe just now. Try another photo in brighter light.');
}

function linesToList(value: string) {
  return value.split('\n').map(line => line.trim()).filter(Boolean);
}

export function RecipePhotoImportFlow({ onClose, onSave }: RecipePhotoImportFlowProps) {
  const fileInputRef = useRef<HTMLInputElement>(null);
  const cameraInputRef = useRef<HTMLInputElement>(null);
  const closeButtonRef = useRef<HTMLButtonElement>(null);
  const [stage, setStage] = useState<'choose' | 'review'>('choose');
  const [error, setError] = useState('');
  const [incompleteConfirmed, setIncompleteConfirmed] = useState(false);
  const [titleError, setTitleError] = useState('');
  const extraction = useExtractRecipePhoto();
  const form = useForm<RecipeFormValues>({
    defaultValues: {
      title: '',
      category: 'entree',
      description: '',
      ingredientsText: '',
      instructionsText: '',
      prepMinutesText: '',
    },
  });
  const { register, handleSubmit, watch, setValue } = form;
  const values = watch();
  const title = values.title ?? '';
  const ingredients = linesToList(values.ingredientsText ?? '');
  const instructions = linesToList(values.instructionsText ?? '');
  const prepText = (values.prepMinutesText ?? '').trim();
  const prepMinutes = prepText ? Number(prepText) : undefined;
  const prepInvalid = prepText !== '' && (!Number.isInteger(prepMinutes) || (prepMinutes ?? 0) < 1 || (prepMinutes ?? 0) > 600);
  const missingFields: RecipePhotoExtraction['missingFields'] = [
    ...(ingredients.length === 0 ? ['ingredients' as const] : []),
    ...(instructions.length === 0 ? ['instructions' as const] : []),
    ...(prepMinutes === undefined || prepInvalid ? ['prepMinutes' as const] : []),
  ];
  const incomplete = missingFields.length > 0;

  useScrollLock();
  const sheetRef = useSheetDrag<HTMLElement>(onClose, !extraction.isPending);
  useEffect(() => {
    closeButtonRef.current?.focus();
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKeyDown);
    return () => document.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

  const openFilePicker = (camera = false) => {
    (camera ? cameraInputRef : fileInputRef).current?.click();
  };

  const handleFile = async (file?: File) => {
    if (!file) return;
    setError('');
    setIncompleteConfirmed(false);
    setTitleError('');

    if (!imageTypes.includes(file.type)) {
      setError('Choose a JPEG, PNG, or WebP photo. We’ll make a smaller, private copy for reading.');
      return;
    }
    if (typeof createImageBitmap !== 'function') {
      setError('This browser can’t prepare photos for recipe reading. Try a recent browser or add the recipe by hand.');
      return;
    }

    let bitmap: ImageBitmap | undefined;
    try {
      bitmap = await createImageBitmap(file);
      if (!bitmap.width || !bitmap.height) throw new Error('This image has no readable dimensions.');
      const scale = Math.min(1, 1600 / bitmap.width, 1600 / bitmap.height);
      const canvas = document.createElement('canvas');
      canvas.width = Math.max(1, Math.round(bitmap.width * scale));
      canvas.height = Math.max(1, Math.round(bitmap.height * scale));
      const context = canvas.getContext('2d');
      if (!context) throw new Error('Your browser could not prepare this photo.');
      context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
      bitmap.close();
      bitmap = undefined;

      const compressed = await new Promise<Blob>((resolve, reject) => {
        canvas.toBlob(blob => {
          if (blob) resolve(blob);
          else reject(new Error('Your browser couldn’t compress this photo. Try another image.'));
        }, 'image/jpeg', 0.82);
      });
      const dataUrl = await new Promise<string>((resolve, reject) => {
        const reader = new FileReader();
        reader.onload = () => typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('The photo could not be opened.'));
        reader.onerror = () => reject(new Error('The photo could not be opened. Please choose it again.'));
        reader.readAsDataURL(compressed);
      });
      const imageData = dataUrl.split(',')[1] ?? '';
      if (!imageData) throw new Error('The photo could not be prepared. Please choose it again.');
      if (imageData.length > maxBase64Length) {
        throw new Error('That photo is still a little too large to read. Try a closer crop or a smaller image.');
      }

      extraction.mutate({ data: { imageData, mimeType: 'image/jpeg' } }, {
        onSuccess: (recipe: RecipePhotoExtraction) => {
          setValue('title', recipe.title ?? '');
          setValue('category', recipe.category ?? 'entree');
          setValue('description', recipe.description ?? '');
          setValue('ingredientsText', (recipe.ingredients ?? []).join('\n'));
          setValue('instructionsText', (recipe.instructions ?? []).join('\n'));
          setValue('prepMinutesText', recipe.prepMinutes === undefined ? '' : String(recipe.prepMinutes));
          setStage('review');
          setIncompleteConfirmed(false);
          setError('');
        },
        onError: (requestError: unknown) => setError(errorMessage(requestError)),
      });
    } catch (photoError) {
      setError(errorMessage(photoError));
    } finally {
      bitmap?.close();
    }
  };

  const saveRecipe = handleSubmit(() => {
    const cleanTitle = title.trim();
    if (!cleanTitle) {
      setTitleError('Give this recipe a name before saving.');
      return;
    }
    if (prepInvalid) {
      setError('Prep time must be a whole number from 1 to 600 minutes, or left blank.');
      return;
    }
    if (incomplete && !incompleteConfirmed) {
      setIncompleteConfirmed(true);
      return;
    }
    const recipe: RecipePhotoExtraction = {
      title: cleanTitle,
      category: values.category,
      description: (values.description ?? '').trim(),
      ingredients,
      instructions,
      ...(prepMinutes === undefined ? {} : { prepMinutes }),
      missingFields,
    };
    onSave(recipe);
  });

  const retry = () => {
    setStage('choose');
    setError('');
    setIncompleteConfirmed(false);
  };

  return (<BodyPortal>
    <div
      className="fit-visible z-50 flex items-end justify-center bg-sunset-denim/35 p-0 backdrop-blur-[3px] sm:items-center sm:p-5"
      data-testid="dialog-recipe-photo-import-backdrop"
      onMouseDown={event => {
        if (event.target === event.currentTarget && !extraction.isPending) onClose();
      }}
    >
      <section
        ref={sheetRef}
        role="dialog"
        aria-modal="true"
        aria-labelledby="recipe-import-title"
        aria-describedby="recipe-import-intro"
        className="soft-shadow relative max-h-[calc((var(--app-height,100dvh)-var(--keyboard-inset,0px))*.94)] w-full overflow-y-auto overflow-x-hidden overscroll-contain rounded-t-[28px] border border-border bg-card p-5 sm:max-w-[690px] sm:rounded-[28px] sm:p-7"
        data-testid="dialog-recipe-photo-import"
      >
        <div className="pointer-events-none absolute -right-12 -top-16 h-44 w-44 rounded-full bg-sunset-sun-soft/70" />
        <div className="relative flex items-start justify-between gap-4">
          <div>
            <p className="mb-2 text-[10px] font-bold uppercase tracking-[.18em] text-primary">A little recipe rescue</p>
            <h2 id="recipe-import-title" className="serif text-[29px] leading-tight text-foreground sm:text-[34px]">
              {stage === 'review' ? 'Give it a quick look.' : 'Bring a recipe to life.'}
            </h2>
            <p id="recipe-import-intro" className="mt-2 max-w-md text-[13px] leading-relaxed text-muted-foreground">
              {stage === 'review'
                ? 'We’ve gathered what we could read. Tidy anything up before it joins your recipe box.'
                : 'Choose a clear photo of a recipe page. We’ll read it, then let you make it yours.'}
            </p>
          </div>
          <button
            ref={closeButtonRef}
            type="button"
            onClick={onClose}
            aria-label="Close recipe photo import"
            data-testid="button-close-recipe-import"
            className="relative grid h-10 w-10 shrink-0 place-items-center rounded-full border border-border bg-card text-muted-foreground transition hover:bg-muted focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-primary"
          >
            <X size={18} />
          </button>
        </div>

        {stage === 'choose' && (
          <div className="relative mt-6">
            <div className="rounded-[22px] border border-dashed border-border bg-sunset-sun-soft p-5 sm:p-7">
              <div className="mx-auto grid h-14 w-14 place-items-center rounded-[19px] bg-card text-muted-foreground shadow-sm">
                {extraction.isPending ? <LoaderCircle className="animate-spin" size={25} aria-hidden="true" /> : <ImagePlus size={25} strokeWidth={1.7} aria-hidden="true" />}
              </div>
              <div className="mt-4 text-center">
                <p className="serif text-[21px] text-foreground">{extraction.isPending ? 'Reading the page…' : 'A clear, well-lit page works best.'}</p>
                <p className="mx-auto mt-1 max-w-sm text-xs leading-relaxed text-muted-foreground">
                  {extraction.isPending ? 'Finding the ingredients and the little steps. This usually takes a few seconds.' : 'JPEG, PNG, or WebP. Your photo is compressed for reading and is not kept.'}
                </p>
              </div>
              {extraction.isPending && (
                <div role="status" aria-live="polite" className="mx-auto mt-5 max-w-xs" data-testid="status-recipe-photo-progress">
                  <div className="h-2 overflow-hidden rounded-full bg-white">
                    <div className="h-full w-2/3 animate-pulse rounded-full bg-primary" />
                  </div>
                  <p className="mt-2 text-center text-[11px] font-semibold text-muted-foreground">Looking for the good bits</p>
                </div>
              )}
            </div>
            {error && (
              <div role="alert" className="mt-4 flex items-start gap-2 rounded-2xl border border-destructive/30 bg-error-soft px-4 py-3 text-[12px] leading-relaxed text-destructive" data-testid="status-recipe-photo-error">
                <span className="mt-0.5 font-bold">A small hiccup.</span>
                <span>{error}</span>
              </div>
            )}
            <div className="mt-5 grid gap-3 sm:grid-cols-2">
              <input
                ref={fileInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                className="sr-only"
                aria-label="Choose a recipe photo"
                data-testid="input-recipe-photo-file"
                onChange={event => {
                  void handleFile(event.currentTarget.files?.[0]);
                  event.currentTarget.value = '';
                }}
              />
              <input
                ref={cameraInputRef}
                type="file"
                accept="image/jpeg,image/png,image/webp"
                capture="environment"
                className="sr-only"
                aria-label="Take a recipe photo"
                data-testid="input-recipe-photo-camera"
                onChange={event => {
                  void handleFile(event.currentTarget.files?.[0]);
                  event.currentTarget.value = '';
                }}
              />
              <button
                type="button"
                onClick={() => openFilePicker()}
                disabled={extraction.isPending}
                data-testid="button-choose-recipe-photo"
                className="bouncy flex min-h-12 items-center justify-center gap-2 rounded-full bg-primary px-5 text-[13px] font-bold text-primary-foreground shadow-sm disabled:cursor-wait disabled:opacity-60"
              >
                <ImagePlus size={17} /> Choose a photo
              </button>
              <button
                type="button"
                onClick={() => openFilePicker(true)}
                disabled={extraction.isPending}
                data-testid="button-take-recipe-photo"
                className="bouncy flex min-h-12 items-center justify-center gap-2 rounded-full border border-border bg-card px-5 text-[13px] font-bold text-muted-foreground disabled:cursor-wait disabled:opacity-60"
              >
                <Camera size={17} /> Take a photo
              </button>
            </div>
            <p className="mt-4 text-center text-[10px] leading-relaxed text-muted-foreground" data-testid="text-recipe-photo-privacy">
              Only the compressed copy is sent for extraction. The photo itself is not saved.
            </p>
          </div>
        )}

        {stage === 'review' && (
          <Form {...form}>
            <form onSubmit={saveRecipe} className="relative mt-5 space-y-4" data-testid="form-recipe-photo-review">
              <div className="grid gap-4 sm:grid-cols-[1fr_190px]">
                <label className="block text-[11px] font-bold text-foreground">
                  Recipe name <span className="text-destructive">Required</span>
                  <input
                    {...register('title', { onChange: () => setTitleError('') })}
                    autoComplete="off"
                    maxLength={120}
                    aria-invalid={Boolean(titleError)}
                    aria-describedby={titleError ? 'recipe-title-error' : undefined}
                    data-testid="input-recipe-title"
                    className="field mt-1.5 bg-card"
                    placeholder="A name for this one"
                  />
                  {titleError && <span id="recipe-title-error" role="alert" className="mt-1 block text-[11px] font-medium text-destructive" data-testid="status-recipe-title-error">{titleError}</span>}
                </label>
                <label className="block text-[11px] font-bold text-foreground">
                  Kind of dish
                  <span className="relative mt-1.5 block">
                    <select {...register('category')} data-testid="select-recipe-category" className="field appearance-none bg-card pr-9">
                      {categories.map(item => <option key={item.value} value={item.value}>{item.label}</option>)}
                    </select>
                    <ChevronDown size={15} className="pointer-events-none absolute right-3 top-1/2 -translate-y-1/2 text-muted-foreground" aria-hidden="true" />
                  </span>
                </label>
              </div>

              <label className="block text-[11px] font-bold text-foreground">
                A short note
                <textarea {...register('description')} maxLength={500} rows={2} data-testid="input-recipe-description" className="field mt-1.5 resize-y bg-white" placeholder="What makes this one worth making?" />
              </label>

              <div className="grid gap-4 sm:grid-cols-2">
                <label className="block text-[11px] font-bold text-foreground">
                  Ingredients <span className="font-normal text-muted-foreground">one per line</span>
                  <textarea {...register('ingredientsText')} rows={5} data-testid="input-recipe-ingredients" className={`field mt-1.5 resize-y bg-card ${missingFields.includes('ingredients') ? 'border-destructive bg-error-soft' : ''}`} placeholder={'2 ripe tomatoes\n1 tbsp olive oil\nA pinch of salt'} />
                </label>
                <label className="block text-[11px] font-bold text-foreground">
                  Directions <span className="font-normal text-muted-foreground">one step per line</span>
                  <textarea {...register('instructionsText')} rows={5} data-testid="input-recipe-instructions" className={`field mt-1.5 resize-y bg-card ${missingFields.includes('instructions') ? 'border-destructive bg-error-soft' : ''}`} placeholder={'Warm the pan over medium heat.\nAdd the tomatoes and cook until soft.'} />
                </label>
              </div>

              <label className="block max-w-[220px] text-[11px] font-bold text-foreground">
                Prep time <span className="font-normal text-muted-foreground">minutes</span>
                <input
                  {...register('prepMinutesText', { onChange: () => setError('') })}
                  type="number"
                  min={1}
                  max={600}
                  step={1}
                  inputMode="numeric"
                  data-testid="input-recipe-prep-minutes"
                  aria-invalid={prepInvalid}
                  className={`field mt-1.5 bg-card ${missingFields.includes('prepMinutes') ? 'border-destructive bg-error-soft' : ''}`}
                  placeholder="For example, 25"
                />
              </label>

              {incomplete && (
                <div role="status" aria-live="polite" className="rounded-2xl border border-secondary/50 bg-warning-soft px-4 py-3" data-testid="status-recipe-missing-fields">
                  <p className="text-[12px] font-bold text-warning">A couple of details are still open.</p>
                  <p className="mt-1 text-[11px] leading-relaxed text-warning">
                    {[
                      missingFields.includes('ingredients') ? 'Ingredients' : '',
                      missingFields.includes('instructions') ? 'directions' : '',
                      missingFields.includes('prepMinutes') ? 'prep time' : '',
                    ].filter(Boolean).join(', ')} could use a quick check. Fill them in, or choose to save with what you have.
                  </p>
                  {incompleteConfirmed && (
                    <label className="mt-2 flex items-start gap-2 text-[11px] font-semibold text-warning">
                      <input type="checkbox" checked onChange={() => setIncompleteConfirmed(false)} data-testid="checkbox-confirm-incomplete-recipe" className="mt-0.5 accent-primary" />
                      I’ve checked the gaps and want to save this recipe as-is.
                    </label>
                  )}
                </div>
              )}
              {error && <p role="alert" className="rounded-xl bg-error-soft px-3 py-2 text-[11px] font-medium text-destructive" data-testid="status-recipe-review-error">{error}</p>}

              <div className="flex flex-col-reverse gap-2 border-t border-border pt-4 sm:flex-row sm:justify-between">
                <button
                  type="button"
                  onClick={retry}
                  data-testid="button-replace-recipe-photo"
                  className="flex min-h-11 items-center justify-center gap-2 rounded-full px-4 text-[12px] font-bold text-muted-foreground transition hover:bg-muted"
                >
                  <RotateCcw size={15} /> Use another photo
                </button>
                <button
                  type="submit"
                  disabled={!title.trim() || prepInvalid}
                  data-testid="button-save-imported-recipe"
                  className="bouncy flex min-h-11 items-center justify-center gap-2 rounded-full bg-primary px-6 text-[13px] font-bold text-primary-foreground disabled:cursor-not-allowed disabled:opacity-45"
                >
                  <Check size={16} /> {incomplete && incompleteConfirmed ? 'Save recipe anyway' : 'Save recipe'}
                </button>
              </div>
              <p className="text-center text-[10px] text-muted-foreground" data-testid="text-recipe-photo-not-retained">
                The source photo is not attached to your saved recipe.
              </p>
            </form>
          </Form>
        )}
      </section>
    </div></BodyPortal>
  );
}
