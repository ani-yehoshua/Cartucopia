'use client';

import { useCallback, useEffect, useRef } from 'react';

const IGNORE = 'button,a,select,input,textarea,label,[data-swipe-ignore]';
const FLY_MS = 240;

/** Moves the card and sets --swipe from -1 (far left) to 1 (far right). */
function place(el: HTMLElement, x: number, y: number) {
  const width = el.offsetWidth || 320;
  el.style.transform = x || y ? `translate3d(${x}px, ${y}px, 0) rotate(${(x / width) * 14}deg)` : '';
  el.style.setProperty('--swipe', String(Math.max(-1, Math.min(1, x / (width * 0.4)))));
}

function springBack(el: HTMLElement) {
  el.style.transition = 'transform .38s cubic-bezier(.2,1.4,.4,1)';
  place(el, 0, 0);
}


export interface SwipeCardOptions {
  /** Called once the card has flown off: true for right (yes), false for left. */
  onSwipe: (yes: boolean) => void;
  /** Return false to keep the card (it springs back), e.g. to ask something first. */
  allow?: (yes: boolean) => boolean;
  enabled?: boolean;
  /** Which card is showing, when each card is a new element (its React key). */
  cardKey?: string;
  /**
   * Leave the card off-screen after a swipe, for a deck whose next card comes
   * back from the server (it arrives under a new key).
   */
  stayGone?: boolean;
}

/**
 * A card you can pick up: it follows the finger (or mouse) sideways with a
 * little tilt, and flies off when dragged far enough or flicked; otherwise it
 * springs back. Up-and-down drags still scroll the page. Buttons, links and
 * fields inside the card don't start a drag.
 *
 * While it moves, the card's `--swipe` goes from -1 (all the way left) to 1
 * (all the way right), for "yes" / "no" stamps drawn in CSS.
 * `fling(yes)` sends the card off the same way, for the ✓ and ✕ buttons.
 */
export function useSwipeCard<T extends HTMLElement>({ onSwipe, allow, enabled = true, cardKey, stayGone = false }: SwipeCardOptions) {
  const ref = useRef<T>(null);
  const callbacks = useRef({ onSwipe, allow, stayGone });
  useEffect(() => { callbacks.current = { onSwipe, allow, stayGone }; });
  const busy = useRef(false);

  const fly = useCallback((yes: boolean, fromY = 0) => {
    const el = ref.current;
    if (!el || busy.current) return;
    if (callbacks.current.allow && !callbacks.current.allow(yes)) { springBack(el); return; }
    busy.current = true;
    const distance = (window.innerWidth + el.offsetWidth) * (yes ? 1 : -1);
    el.style.transition = `transform ${FLY_MS}ms cubic-bezier(.4,.1,.8,.6), opacity ${FLY_MS}ms ease-in`;
    el.style.transform = `translate3d(${distance}px, ${fromY + 30}px, 0) rotate(${yes ? 24 : -24}deg)`;
    el.style.setProperty('--swipe', yes ? '1' : '-1');
    el.style.opacity = '0';
    window.setTimeout(() => {
      busy.current = false;
      callbacks.current.onSwipe(yes);
      // If the same element shows the next card, put it back in place.
      if (ref.current === el && !callbacks.current.stayGone) {
        el.style.transition = 'none';
        place(el, 0, 0);
        el.style.opacity = '';
      }
    }, FLY_MS);
  }, []);

  useEffect(() => {
    const el = ref.current;
    if (!el || !enabled) return;
    let start: { x: number; y: number; id: number } | null = null;
    let dragging = false;
    let last = { x: 0, t: 0 };
    let velocity = 0;
    let offset = { x: 0, y: 0 };

    const down = (event: PointerEvent) => {
      if (busy.current || (event.pointerType === 'mouse' && event.button !== 0)) return;
      if ((event.target as Element).closest(IGNORE)) return;
      start = { x: event.clientX, y: event.clientY, id: event.pointerId };
      dragging = false;
      last = { x: event.clientX, t: event.timeStamp };
      velocity = 0;
    };
    const move = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      const dx = event.clientX - start.x;
      const dy = event.clientY - start.y;
      if (!dragging) {
        if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) { start = null; return; } // a scroll
        if (Math.abs(dx) < 8) return;
        dragging = true;
        try { el.setPointerCapture(event.pointerId); } catch { /* the pointer may already be gone */ }
        el.style.transition = 'none';
        el.classList.add('is-dragging');
      }
      const dt = Math.max(1, event.timeStamp - last.t);
      velocity = 0.7 * velocity + 0.3 * ((event.clientX - last.x) / dt);
      last = { x: event.clientX, t: event.timeStamp };
      offset = { x: dx, y: dy * 0.25 };
      place(el, offset.x, offset.y);
    };
    const up = (event: PointerEvent) => {
      if (!start || event.pointerId !== start.id) return;
      start = null;
      if (!dragging) return;
      dragging = false;
      el.classList.remove('is-dragging');
      const width = el.offsetWidth || 320;
      const far = Math.abs(offset.x) > width * 0.32;
      const flick = Math.abs(velocity) > 0.55 && Math.abs(offset.x) > 30 && Math.sign(velocity) === Math.sign(offset.x);
      if (far || flick) fly(offset.x > 0, offset.y);
      else springBack(el);
    };
    const cancel = () => {
      if (dragging) { el.classList.remove('is-dragging'); springBack(el); }
      start = null;
      dragging = false;
    };
    // A drag that started on the card shouldn't also click what's under the finger.
    const click = (event: MouseEvent) => { if (el.style.transform) event.stopPropagation(); };
    el.addEventListener('pointerdown', down);
    el.addEventListener('pointermove', move);
    el.addEventListener('pointerup', up);
    el.addEventListener('pointercancel', cancel);
    el.addEventListener('click', click, true);
    return () => {
      el.removeEventListener('pointerdown', down);
      el.removeEventListener('pointermove', move);
      el.removeEventListener('pointerup', up);
      el.removeEventListener('pointercancel', cancel);
      el.removeEventListener('click', click, true);
    };
  }, [enabled, fly, cardKey]);

  return { ref, fling: fly };
}
