'use client';

import { apiUrl, isNativeApp } from '@/lib/platform';
import { useRef, useState } from 'react';
import { useUploadMealPhoto } from '@/lib/api/client';
import { ImagePlus, LoaderCircle, X } from 'lucide-react';
import { friendlyApiError } from '@/lib/api-error';

const imageTypes = ['image/jpeg', 'image/png', 'image/webp'];
const maxBase64Length = 4_500_000;

const STARTER_PHOTO_PATH = '/api/storage/public-objects/cartucopia/starter-recipes/';

export function mealPhotoSrc(imageUrl: string) {
  // The App Store app ships the starter photos, so they show offline.
  if (isNativeApp && imageUrl.startsWith(STARTER_PHOTO_PATH)) return `/starter-recipes/${imageUrl.slice(STARTER_PHOTO_PATH.length)}`;
  return apiUrl(imageUrl);
}

/** Shrinks a chosen photo to a 1200px JPEG and returns its base64 bytes. */
async function prepareJpeg(file: File): Promise<string> {
  if (typeof createImageBitmap !== 'function') throw new Error('This browser can’t prepare photos. Try a recent browser.');
  const bitmap = await createImageBitmap(file);
  try {
    if (!bitmap.width || !bitmap.height) throw new Error('That image has no readable size.');
    const scale = Math.min(1, 1200 / bitmap.width, 1200 / bitmap.height);
    const canvas = document.createElement('canvas');
    canvas.width = Math.max(1, Math.round(bitmap.width * scale));
    canvas.height = Math.max(1, Math.round(bitmap.height * scale));
    const context = canvas.getContext('2d');
    if (!context) throw new Error('Your browser couldn’t prepare this photo.');
    context.drawImage(bitmap, 0, 0, canvas.width, canvas.height);
    const blob = await new Promise<Blob>((resolve, reject) => canvas.toBlob(b => (b ? resolve(b) : reject(new Error('Your browser couldn’t compress this photo.'))), 'image/jpeg', 0.82));
    const dataUrl = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader();
      reader.onload = () => (typeof reader.result === 'string' ? resolve(reader.result) : reject(new Error('The photo could not be opened.')));
      reader.onerror = () => reject(new Error('The photo could not be opened.'));
      reader.readAsDataURL(blob);
    });
    const data = dataUrl.split(',')[1] ?? '';
    if (!data) throw new Error('The photo could not be prepared.');
    if (data.length > maxBase64Length) throw new Error('That photo is a little too large. Try a smaller one.');
    return data;
  } finally {
    bitmap.close();
  }
}

type MealPhotoFieldProps = {
  value: string | undefined;
  onChange: (imageUrl: string | undefined) => void;
  onBusyChange?: (busy: boolean) => void;
};

export function MealPhotoField({ value, onChange, onBusyChange }: MealPhotoFieldProps) {
  const input = useRef<HTMLInputElement>(null);
  const upload = useUploadMealPhoto();
  const [error, setError] = useState('');
  const busy = upload.isPending;

  const choose = async (file: File | undefined) => {
    if (!file) return;
    setError('');
    if (!imageTypes.includes(file.type)) {
      setError('Choose a JPEG, PNG, or WebP photo.');
      return;
    }
    onBusyChange?.(true);
    try {
      const imageData = await prepareJpeg(file);
      const saved = await upload.mutateAsync({ data: { imageData, mimeType: 'image/jpeg' } });
      onChange(saved.imageUrl);
    } catch (e) {
      setError(friendlyApiError(e, 'We couldn’t save that photo just now.'));
    } finally {
      onBusyChange?.(false);
      if (input.current) input.current.value = '';
    }
  };

  return (
    <div>
      <span className="mb-1.5 block text-xs font-semibold text-muted-foreground">Photo</span>
      {value ? (
        <div className="relative overflow-hidden rounded-2xl border border-border">
          <img src={mealPhotoSrc(value)} alt="Your meal" className="h-40 w-full object-cover" data-testid="img-meal-photo-preview" />
          <div className="absolute bottom-2 right-2 flex gap-2">
            <button type="button" onClick={() => input.current?.click()} disabled={busy} className="flex min-h-9 items-center gap-1.5 rounded-full bg-card/95 px-3 text-xs font-bold text-sunset-denim shadow" data-testid="button-change-meal-photo">
              {busy ? <LoaderCircle size={14} className="animate-spin" /> : <ImagePlus size={14} />} Change
            </button>
            <button type="button" onClick={() => onChange(undefined)} disabled={busy} className="flex min-h-9 items-center gap-1 rounded-full bg-card/95 px-3 text-xs font-bold text-sunset-coral shadow" data-testid="button-remove-meal-photo">
              <X size={14} /> Remove
            </button>
          </div>
        </div>
      ) : (
        <button type="button" onClick={() => input.current?.click()} disabled={busy} className="flex h-24 w-full flex-col items-center justify-center gap-1 rounded-2xl border border-dashed border-sunset-salmon/50 bg-sunset-sun-soft/60 text-xs font-semibold text-sunset-denim transition hover:bg-sunset-sun-soft" data-testid="button-add-meal-photo">
          {busy ? <LoaderCircle size={18} className="animate-spin" /> : <ImagePlus size={18} />}
          {busy ? 'Saving your photo…' : 'Add a photo of this dish'}
          <span className="text-[10px] font-normal text-muted-foreground">Optional · from your camera roll</span>
        </button>
      )}
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" className="hidden" onChange={e => void choose(e.target.files?.[0])} data-testid="input-meal-photo" />
      {error && <p className="mt-1.5 text-[11px] text-sunset-coral" data-testid="text-meal-photo-error">{error}</p>}
    </div>
  );
}
