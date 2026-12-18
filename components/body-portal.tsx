'use client';

import type { ReactNode } from 'react';
import { createPortal } from 'react-dom';

/**
 * Renders full-screen layers (sheets, setup steps, celebrations) straight into <body>.
 * Pages sit inside an animated wrapper (`.page-enter`), and a transformed ancestor makes
 * `position: fixed` follow that wrapper instead of the screen, so a sheet opened lower
 * on a page would land halfway off it.
 */
export function BodyPortal({ children }: { children: ReactNode }) {
  if (typeof document === 'undefined') return null;
  return createPortal(children, document.body);
}
