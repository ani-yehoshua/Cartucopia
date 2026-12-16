'use client';

/**
 * Where the kitchen is running. On the website the API is same-origin and the
 * session lives in cookies, so everything here is a no-op. In the App Store
 * app (Capacitor, built by `npm run native:build`) the screens are bundled on
 * the phone, so API paths need the server's address and private photos need
 * the sign-in token, which an <img> tag can't send.
 */
import { useEffect, useState } from 'react';

/** The Cartucopia server, e.g. https://cartucopia.vercel.app; empty on the website. */
export const API_ORIGIN = (process.env.NEXT_PUBLIC_API_ORIGIN ?? '').replace(/\/+$/, '');

/** True inside the installed App Store app. */
export const isNativeApp = API_ORIGIN !== '';

/** Absolute address for an API path like /api/..., unchanged on the website. */
export function apiUrl(path: string): string {
  return API_ORIGIN && path.startsWith('/') ? `${API_ORIGIN}${path}` : path;
}

/** The web address to put in links people share or open from email (invites, sign-in links). */
export function webOrigin(): string {
  return API_ORIGIN || window.location.origin;
}

let tokenGetter: (() => Promise<string | null>) | null = null;

/** Set by the native entry point so private photos can be fetched with the session. */
export function setPhotoTokenGetter(getter: (() => Promise<string | null>) | null) {
  tokenGetter = getter;
}

/**
 * Image source for a photo the server only shows to the right people
 * (friends' meal posts, kept receipts). On the website the cookie does the
 * work; in the app the photo is fetched with the token and shown from memory.
 * Returns null while loading and 'error' if it can't be shown.
 */
export function usePrivatePhoto(path: string | null | undefined): string | null | 'error' {
  // The loaded photo, remembered with the path it belongs to.
  const [loaded, setLoaded] = useState<{ path: string; src: string | 'error' } | null>(null);
  useEffect(() => {
    if (!path || !isNativeApp) return;
    let cancelled = false;
    let objectUrl: string | null = null;
    void (async () => {
      try {
        const token = await tokenGetter?.();
        const response = await fetch(apiUrl(path), { headers: token ? { Authorization: `Bearer ${token}` } : {} });
        if (!response.ok) throw new Error(String(response.status));
        objectUrl = URL.createObjectURL(await response.blob());
        if (cancelled) URL.revokeObjectURL(objectUrl); else setLoaded({ path, src: objectUrl });
      } catch {
        if (!cancelled) setLoaded({ path, src: 'error' });
      }
    })();
    return () => { cancelled = true; if (objectUrl) URL.revokeObjectURL(objectUrl); };
  }, [path]);
  if (!path) return null;
  if (!isNativeApp) return path;
  return loaded?.path === path ? loaded.src : null;
}

const AI_CONSENT_KEY = 'pantry-pal-v1:ai-consent';

/** Whether this person said yes to sending photos and links to the AI reader (App Store app only; see native/ai-consent.tsx). */
export function hasAiConsent(): boolean {
  try { return localStorage.getItem(AI_CONSENT_KEY) === 'yes'; } catch { return false; }
}

export function setAiConsent(allowed: boolean) {
  try {
    if (allowed) localStorage.setItem(AI_CONSENT_KEY, 'yes');
    else localStorage.removeItem(AI_CONSENT_KEY);
  } catch { /* storage unavailable */ }
}
