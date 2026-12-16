'use client';

import type { ReactNode } from 'react';

type MealCategory = 'breakfast' | 'entree' | 'soup' | 'side' | 'snack';

const artBackground: Record<MealCategory, string> = {
  breakfast: 'bg-sunset-sun-soft',
  entree: 'bg-sunset-coral-soft',
  soup: 'bg-success-soft',
  side: 'bg-warning-soft',
  snack: 'bg-sunset-sun-soft',
};

const drawings: Record<MealCategory, ReactNode> = {
  breakfast: <>
    <path d="m18 43 5-20c1-4 4-6 8-5l23 5c5 1 7 4 6 9l-3 18-39-7Z" fill="var(--brand-salmon)" stroke="var(--brand-denim)" strokeWidth="2.5" strokeLinejoin="round"/>
    <path d="m23 26 32 6M25 34l28 5" stroke="var(--brand-cream)" strokeWidth="2.2" strokeLinecap="round"/>
    <path d="M62 19c8-5 17 0 17 8 0 6-5 10-12 10-8 0-13-5-12-11 0-3 3-6 7-7Z" fill="var(--brand-cream)" stroke="var(--brand-denim)" strokeWidth="2.3"/>
    <circle cx="67" cy="27" r="4.6" fill="var(--brand-sun)"/>
    <path d="m68 44 4-2m4 5 3-2" stroke="var(--brand-ocean)" strokeWidth="2.2" strokeLinecap="round"/>
  </>,
  entree: <>
    <ellipse cx="49" cy="34" rx="30" ry="22" fill="var(--brand-cream)" stroke="var(--brand-denim)" strokeWidth="2.5"/>
    <ellipse cx="49" cy="34" rx="21" ry="14" fill="var(--brand-sun)" fillOpacity=".52" stroke="var(--brand-ocean)" strokeWidth="1.8"/>
    <path d="M32 33c4-8 10 8 15 0s10 8 15 0 9 5 12 1M36 40c4-6 8 5 12 0s8 5 12 0" fill="none" stroke="var(--brand-coral)" strokeWidth="3" strokeLinecap="round"/>
    <circle cx="44" cy="27" r="2" fill="var(--brand-ocean)"/><circle cx="58" cy="43" r="2" fill="var(--brand-ocean)"/>
    <path d="M15 16v15m-4-15v7m4-7v7m4-7v7m-4 8v20M84 16c-5 4-6 11-2 16h3v20m-1-36v36" fill="none" stroke="var(--brand-denim)" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round"/>
  </>,
  soup: <>
    <path d="M19 33h59c-2 16-13 24-30 24S21 49 19 33Z" fill="var(--brand-coral)" fillOpacity=".78" stroke="var(--brand-denim)" strokeWidth="2.5" strokeLinejoin="round"/>
    <path d="M23 32c4-5 9 4 14 0s9 4 14 0 9 4 14 0 9 4 13 0" fill="none" stroke="var(--brand-sun)" strokeWidth="3" strokeLinecap="round"/>
    <path d="M34 22c-4-4 3-6 0-11m15 12c-4-4 3-7 0-12m15 12c-4-4 3-6 0-11" fill="none" stroke="var(--brand-ocean)" strokeWidth="2.3" strokeLinecap="round"/>
    <path d="M15 35c-2 0-4 2-4 4s2 4 4 4m67-8c3 0 5 2 5 5s-2 5-5 5" fill="none" stroke="var(--brand-denim)" strokeWidth="2.3" strokeLinecap="round"/>
  </>,
  side: <>
    <path d="M25 50c-1-14 7-25 21-29 1 15-6 26-21 29Z" fill="var(--brand-ocean)" stroke="var(--brand-denim)" strokeWidth="2.2" strokeLinejoin="round"/>
    <path d="M49 48c1-17 11-27 27-27 0 16-9 27-27 27Z" fill="var(--brand-salmon)" stroke="var(--brand-denim)" strokeWidth="2.2" strokeLinejoin="round"/>
    <path d="M27 48 43 29m8 18 18-20" stroke="var(--brand-cream)" strokeWidth="2" strokeLinecap="round"/>
    <path d="m42 18 2-6m6 7 4-5m-21 9-5-4m42 6 7-5" stroke="var(--brand-ocean)" strokeWidth="2.4" strokeLinecap="round"/>
    <path d="M46 51c3 3 5 5 7 8" stroke="var(--brand-denim)" strokeWidth="2.4" strokeLinecap="round"/>
  </>,
  snack: <>
    <path d="M19 43c-4-6-1-15 7-18 3-8 12-11 19-6 7-7 19-4 21 5 10 2 14 13 8 21-6 7-20 9-33 7-10-1-18-3-22-9Z" fill="var(--brand-sun)" stroke="var(--brand-denim)" strokeWidth="2.5" strokeLinejoin="round"/>
    <path d="m30 28 8 24m7-32 5 34m11-29-3 26m10-19 5 12" fill="none" stroke="var(--brand-salmon)" strokeWidth="3" strokeLinecap="round"/>
    <path d="M22 43c12-8 30-10 53-5" fill="none" stroke="var(--brand-cream)" strokeWidth="2.4" strokeLinecap="round"/>
  </>,
};

export function MealCategoryArt({ category, size = 'section' }: { category: MealCategory; size?: 'section' | 'card' | 'cover' }) {
  const sizeClass = size === 'cover'
    ? 'h-[142px] w-full rounded-[20px]'
    : size === 'section'
      ? 'h-[58px] w-[76px] rounded-[18px]'
      : 'h-[48px] w-[62px] rounded-[15px]';

  return (
    <span className={`inline-flex shrink-0 items-center justify-center overflow-hidden ${sizeClass} ${artBackground[category]}`} aria-hidden="true">
      <svg viewBox="0 0 100 64" className={size === 'cover' ? 'h-[176px] w-[275px] max-w-none' : 'h-full w-full'} fill="none" focusable="false">
        {drawings[category]}
      </svg>
    </span>
  );
}
