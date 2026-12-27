'use client';

import { useEffect, useRef } from 'react';

/**
 * Pull a bottom sheet down to close it, like the phone's own sheets. The drag
 * starts only when the sheet is scrolled to its top and the finger moves down,
 * so scrolling the sheet's content and typing in its fields work as before.
 * Past 110px, or a quick flick, closes it; otherwise it springs back.
 */
export function useSheetDrag<T extends HTMLElement>(onClose: () => void, enabled = true) {
  const ref = useRef<T>(null);
  const close = useRef(onClose);
  useEffect(() => { close.current = onClose; }, [onClose]);

  useEffect(() => {
    const sheet = ref.current;
    if (!sheet || !enabled) return;
    let startY = 0;
    let startX = 0;
    let startTime = 0;
    let offset = 0;
    let state: 'idle' | 'maybe' | 'dragging' | 'scrolling' = 'idle';

    const setOffset = (value: number, animate: boolean) => {
      offset = value;
      // The opening animation's last frame would otherwise hold the sheet in place.
      sheet.style.animation = 'none';
      sheet.style.transition = animate ? 'transform .22s cubic-bezier(.2,.8,.25,1)' : 'none';
      sheet.style.transform = value ? `translateY(${value}px)` : '';
    };
    const onStart = (event: TouchEvent) => {
      if (event.touches.length !== 1) { state = 'idle'; return; }
      const target = event.target as HTMLElement | null;
      // Sliders and text being selected keep their own gestures.
      if (target?.closest('input[type="range"], textarea:focus')) { state = 'idle'; return; }
      startY = event.touches[0].clientY;
      startX = event.touches[0].clientX;
      startTime = Date.now();
      state = sheet.scrollTop <= 0 ? 'maybe' : 'scrolling';
    };
    const onMove = (event: TouchEvent) => {
      if (state === 'idle' || state === 'scrolling') return;
      const dy = event.touches[0].clientY - startY;
      const dx = event.touches[0].clientX - startX;
      if (state === 'maybe') {
        if (Math.abs(dy) < 6 && Math.abs(dx) < 6) return;
        // Up, or more sideways than down: leave it to scrolling.
        if (dy <= 0 || Math.abs(dx) > Math.abs(dy)) { state = 'scrolling'; return; }
        state = 'dragging';
        (document.activeElement as HTMLElement | null)?.blur?.();
      }
      event.preventDefault();
      setOffset(Math.max(0, dy), false);
    };
    const onEnd = () => {
      if (state !== 'dragging') { state = 'idle'; return; }
      state = 'idle';
      const speed = offset / Math.max(1, Date.now() - startTime);
      if (offset > 110 || (offset > 40 && speed > 0.6)) {
        setOffset(sheet.offsetHeight, true);
        window.setTimeout(() => close.current(), 180);
      } else {
        setOffset(0, true);
      }
    };

    sheet.addEventListener('touchstart', onStart, { passive: true });
    sheet.addEventListener('touchmove', onMove, { passive: false });
    sheet.addEventListener('touchend', onEnd);
    sheet.addEventListener('touchcancel', onEnd);
    return () => {
      sheet.removeEventListener('touchstart', onStart);
      sheet.removeEventListener('touchmove', onMove);
      sheet.removeEventListener('touchend', onEnd);
      sheet.removeEventListener('touchcancel', onEnd);
    };
  }, [enabled]);

  return ref;
}
