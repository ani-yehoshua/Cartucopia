'use client';

import { useEffect, useState, type PointerEvent } from 'react';
import { ArrowLeft, ArrowRight, Check, Heart, Leaf, Sparkles, Soup } from 'lucide-react';

export interface OnboardingPagerProps {
  /** Begin the existing sign-in flow. */
  onSignIn: () => void;
  /** Enter the demo week supplied by the host application. */
  onEnterDemoWeek: () => void;
  /** Mark the introductory pager as complete. */
  onComplete: () => void;
  /** Optional page to show first, useful for controlled presentation previews. */
  initialPage?: 0 | 1 | 2;
  /** Optional class names for the outermost wrapper. */
  className?: string;
}

const pages = [
  {
    title: 'Swipe together',
    eyebrow: 'Two cooks. One good plan.',
    description:
      'Pick dinners side by side, one quick yes or not-tonight at a time. Your own account, the same kitchen.',
    Icon: Heart,
    number: '01',
    accent: '#F08C5B',
    stamp: 'A little teamwork',
  },
  {
    title: 'Use what you’ve got',
    eyebrow: 'The good stuff is already here.',
    description:
      'Start with what’s tucked in the fridge and pantry. Make room for the ingredients that need their moment.',
    Icon: Leaf,
    number: '02',
    accent: '#3E6778',
    stamp: 'Less left behind',
  },
  {
    title: 'Watch your savings stack up',
    eyebrow: 'Small wins add up at the table.',
    description:
      'Track what you use, what you save, and the lovely little difference a shared plan can make.',
    Icon: Sparkles,
    number: '03',
    accent: '#D87163',
    stamp: 'Good food, good math',
  },
] as const;

export function OnboardingPager({
  onSignIn,
  onEnterDemoWeek,
  onComplete,
  initialPage = 0,
  className = '',
}: OnboardingPagerProps) {
  const [pageIndex, setPageIndex] = useState<number>(initialPage);
  const [pointerStart, setPointerStart] = useState<number | null>(null);
  useEffect(() => { window.scrollTo(0, 0); }, [pageIndex]);
  const page = pages[pageIndex];
  const PageIcon = page.Icon;
  const finalPage = pageIndex === pages.length - 1;

  const goTo = (nextIndex: number) => {
    setPageIndex(Math.max(0, Math.min(pages.length - 1, nextIndex)));
  };

  const handlePointerUp = (event: PointerEvent<HTMLElement>) => {
    if (pointerStart === null) return;
    const distance = event.clientX - pointerStart;
    if (Math.abs(distance) > 48) goTo(pageIndex + (distance < 0 ? 1 : -1));
    setPointerStart(null);
  };

  return (
    <main
      data-testid="onboarding-pager"
      className={`relative flex min-h-[100dvh] flex-col overflow-hidden bg-[#FFF8EE] px-5 pb-[max(1.25rem,env(safe-area-inset-bottom))] pt-[max(1.25rem,env(safe-area-inset-top))] text-[#1E2F4F] sm:px-8 ${className}`}
    >
      <header className="mx-auto flex w-full max-w-[470px] items-center justify-between">
        <div className="flex items-center gap-2.5" data-testid="text-onboarding-brand">
          <span className="grid h-9 w-9 place-items-center rounded-[13px] bg-[#E5C48A] text-[#1E2F4F]">
            <Soup size={19} strokeWidth={1.9} aria-hidden="true" />
          </span>
          <span className="font-serif text-[19px] tracking-[-.04em]">Cartucopia</span>
        </div>
        <button
          type="button"
          onClick={onEnterDemoWeek}
          data-testid="button-onboarding-demo-week"
          className="min-h-10 rounded-full px-3 text-[12px] font-bold text-[#3E6778] underline decoration-[#E5C48A] decoration-2 underline-offset-4 transition-colors hover:text-[#1E2F4F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3E6778] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFF8EE]"
        >
          Peek at a demo week
        </button>
      </header>

      <section
        aria-roledescription="carousel"
        aria-label="Welcome to Cartucopia"
        className="mx-auto flex w-full max-w-[470px] flex-1 flex-col justify-center py-7"
        onPointerDown={(event) => setPointerStart(event.clientX)}
        onPointerUp={handlePointerUp}
        onPointerCancel={() => setPointerStart(null)}
        data-testid="onboarding-slide"
      >
        <div
          className="relative mx-auto mb-8 flex aspect-[1.14/1] w-full max-w-[340px] items-center justify-center overflow-hidden rounded-[34px] border border-[#1E2F4F]/10"
          style={{ backgroundColor: `${page.accent}18` }}
          aria-hidden="true"
        >
          <div className="absolute -right-10 -top-12 h-40 w-40 rounded-full border border-[#1E2F4F]/15" />
          <div className="absolute -bottom-14 -left-8 h-44 w-44 rounded-full bg-[#E5C48A]/50" />
          <div className="absolute left-7 top-7 rounded-full border border-[#1E2F4F]/15 px-3 py-1.5 text-[10px] font-bold uppercase tracking-[.16em] text-[#3E6778]">
            Kitchen note {page.number}
          </div>
          <div className="relative grid h-[164px] w-[164px] place-items-center rounded-[48px] border-[1.5px] border-[#1E2F4F]/15 bg-[#FFF8EE] shadow-[0_18px_38px_rgba(30,47,79,.12)] rotate-[-5deg]">
            <div
              className="grid h-[104px] w-[104px] place-items-center rounded-full"
              style={{ backgroundColor: page.accent }}
            >
              <PageIcon size={43} strokeWidth={1.6} color="#FFF8EE" />
            </div>
            <span className="absolute -right-5 top-5 grid h-10 w-10 place-items-center rounded-[14px] bg-[#1E2F4F] text-[#FFF8EE] rotate-[13deg]">
              <Check size={19} strokeWidth={2.4} />
            </span>
          </div>
          <span className="absolute bottom-6 right-6 rounded-full bg-[#FFF8EE] px-3 py-2 text-[10px] font-bold text-[#1E2F4F] shadow-sm rotate-[3deg]">
            {page.stamp}
          </span>
        </div>

        <div className="text-center">
          <p className="text-[10px] font-bold uppercase tracking-[.2em] text-[#3E6778]">
            {page.eyebrow}
          </p>
          <h1
            className="mx-auto mt-3 max-w-[410px] font-serif text-[clamp(2.35rem,9vw,3.5rem)] leading-[1.04] tracking-[-.055em]"
            data-testid="text-onboarding-title"
          >
            {page.title}
          </h1>
          <p
            className="mx-auto mt-4 max-w-[360px] text-[14px] leading-[1.75] text-[#3E6778]"
            data-testid="text-onboarding-description"
          >
            {page.description}
          </p>
        </div>
      </section>

      <footer className="mx-auto w-full max-w-[470px]">
        <div className="mb-5 flex items-center justify-center gap-2.5" aria-label={`Page ${pageIndex + 1} of ${pages.length}`}>
          {pages.map((item, index) => (
            <button
              key={item.number}
              type="button"
              onClick={() => goTo(index)}
              aria-label={`Go to page ${index + 1}: ${item.title}`}
              aria-current={index === pageIndex ? 'step' : undefined}
              data-testid={`button-onboarding-page-${index + 1}`}
              className={`h-2.5 rounded-full transition-[width,background-color] duration-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3E6778] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFF8EE] ${
                index === pageIndex ? 'w-8 bg-[#1E2F4F]' : 'w-2.5 bg-[#E5C48A]'
              }`}
            />
          ))}
        </div>

        <div className="flex items-center gap-3">
          {pageIndex > 0 ? (
            <button
              type="button"
              onClick={() => goTo(pageIndex - 1)}
              aria-label="Previous page"
              data-testid="button-onboarding-previous"
              className="grid h-12 w-12 shrink-0 place-items-center rounded-full border border-[#1E2F4F]/15 bg-transparent text-[#1E2F4F] transition-colors hover:bg-[#E5C48A]/30 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3E6778] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFF8EE]"
            >
              <ArrowLeft size={19} aria-hidden="true" />
            </button>
          ) : null}
          <button
            type="button"
            onClick={finalPage ? onComplete : () => goTo(pageIndex + 1)}
            data-testid={finalPage ? 'button-onboarding-complete' : 'button-onboarding-next'}
            className="flex min-h-12 flex-1 items-center justify-center gap-2 rounded-full bg-[#1E2F4F] px-6 text-[14px] font-bold text-[#FFF8EE] shadow-[0_8px_18px_rgba(30,47,79,.16)] transition-colors hover:bg-[#3E6778] focus-visible:outline-none focus-visible:ring-4 focus-visible:ring-[#3E6778]/30 focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFF8EE]"
          >
            {finalPage ? 'Let’s get started' : 'Keep going'}
            {finalPage ? <Check size={17} aria-hidden="true" /> : <ArrowRight size={17} aria-hidden="true" />}
          </button>
        </div>

        <button
          type="button"
          onClick={onSignIn}
          data-testid="button-onboarding-sign-in"
          className="mt-3 min-h-11 w-full rounded-full text-[12px] font-semibold text-[#3E6778] transition-colors hover:text-[#1E2F4F] focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#3E6778] focus-visible:ring-offset-2 focus-visible:ring-offset-[#FFF8EE]"
        >
          Already have an account? <span className="font-bold underline decoration-[#F08C5B] decoration-2 underline-offset-4">Sign in</span>
        </button>
      </footer>
    </main>
  );
}

export default OnboardingPager;
