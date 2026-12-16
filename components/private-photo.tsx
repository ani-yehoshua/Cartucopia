'use client';

import { type ImgHTMLAttributes, useEffect } from 'react';
import { usePrivatePhoto } from '@/lib/platform';

/**
 * An <img> for a photo only some people may see. On the website it is a plain
 * <img>; in the App Store app it waits for the photo to load with the sign-in
 * token, keeping the same box (and its muted background) meanwhile.
 */
export function PrivatePhoto({ path, onError, ...props }: Omit<ImgHTMLAttributes<HTMLImageElement>, 'src'> & { path: string }) {
  const src = usePrivatePhoto(path);
  useEffect(() => {
    if (src === 'error') onError?.({} as never);
  }, [src, onError]);
  if (!src || src === 'error') return <div className={`${props.className ?? ''} min-h-40`} aria-busy={!src} data-testid={props['data-testid' as keyof typeof props] as string | undefined} />;
  // eslint-disable-next-line @next/next/no-img-element -- private photos are served through the API, not next/image
  return <img src={src} onError={onError} {...props} />;
}
