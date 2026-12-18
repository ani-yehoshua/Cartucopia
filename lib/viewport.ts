'use client';

import { useEffect } from 'react';

/**
 * iPhone Safari's toolbars make CSS viewport units unreliable: a `fixed inset-0`
 * screen can reach below what's actually visible, hiding its bottom buttons.
 * `--app-height` / `--app-top` track the visible area so full-screen steps and
 * bottom sheets (the `.fit-visible` class) always end where the screen does.
 */
export function installViewportSize(): () => void {
  const root = document.documentElement;
  const update = () => {
    const viewport = window.visualViewport;
    const height = Math.min(viewport?.height ?? window.innerHeight, window.innerHeight);
    // Follow the visible area only while the keyboard is up; iOS 26 can leave a stale offset after it closes.
    const keyboardUp = height < window.innerHeight - 120;
    root.style.setProperty('--app-height', `${Math.round(height)}px`);
    root.style.setProperty('--app-top', `${keyboardUp ? Math.round(viewport?.offsetTop ?? 0) : 0}px`);
  };
  // After the keyboard closes, nudge the page so Safari puts fixed layers (sheets, tab bar) back in place.
  let settle = 0;
  const onFocusOut = () => {
    window.clearTimeout(settle);
    settle = window.setTimeout(() => {
      const active = document.activeElement;
      if (active instanceof HTMLInputElement || active instanceof HTMLTextAreaElement || active instanceof HTMLSelectElement) return;
      const y = window.scrollY;
      window.scrollTo(window.scrollX, y + 1);
      window.scrollTo(window.scrollX, y);
      update();
    }, 120);
  };
  update();
  window.visualViewport?.addEventListener('resize', update);
  window.visualViewport?.addEventListener('scroll', update);
  window.addEventListener('resize', update);
  window.addEventListener('orientationchange', update);
  document.addEventListener('focusout', onFocusOut);
  return () => {
    window.clearTimeout(settle);
    window.visualViewport?.removeEventListener('resize', update);
    window.visualViewport?.removeEventListener('scroll', update);
    window.removeEventListener('resize', update);
    window.removeEventListener('orientationchange', update);
    document.removeEventListener('focusout', onFocusOut);
  };
}

let locks = 0;
let saved: { html: string; body: string } | null = null;

/** Keep the page behind a full-screen step or sheet from scrolling while it's open. */
export function useScrollLock(active = true) {
  useEffect(() => {
    if (!active) return;
    const html = document.documentElement;
    const body = document.body;
    if (locks === 0) {
      saved = { html: html.style.overflow, body: body.style.overflow };
      html.style.overflow = 'hidden';
      body.style.overflow = 'hidden';
    }
    locks += 1;
    return () => {
      locks -= 1;
      if (locks === 0 && saved) {
        html.style.overflow = saved.html;
        body.style.overflow = saved.body;
        saved = null;
      }
    };
  }, [active]);
}

/** Ref for something that appears below the fold after a tap: brings it into view once. */
export function revealOnMount(node: HTMLElement | null) {
  if (!node) return;
  requestAnimationFrame(() => {
    const rect = node.getBoundingClientRect();
    // Leave room for the bottom tab bar.
    const visibleBottom = window.innerHeight - 96;
    if (rect.top >= 0 && rect.bottom <= visibleBottom) return;
    const reduce = window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    window.scrollTo({ top: Math.max(0, window.scrollY + rect.top - 16), behavior: reduce ? 'auto' : 'smooth' });
  });
}
