import type { ReactNode } from 'react';
import Link from 'next/link';
import { ShoppingBasket } from 'lucide-react';

/**
 * Where people (and App Review) can reach a person. Required on the support
 * page and needed before App Store submission: set NEXT_PUBLIC_SUPPORT_EMAIL
 * in Vercel.
 */
export const SUPPORT_EMAIL = process.env.NEXT_PUBLIC_SUPPORT_EMAIL ?? '';

/** Plain reading pages on the website (privacy, support), in the kitchen's own type and colors. */
export function SitePage({ title, updated, children }: { title: string; updated?: string; children: ReactNode }) {
  return <main className="min-h-[100dvh] bg-background px-5 pb-16 pt-[max(28px,env(safe-area-inset-top))] text-foreground">
    <div className="mx-auto w-full max-w-[680px]">
      <Link href="/" className="mb-10 inline-flex items-center gap-3">
        <span className="grid h-10 w-10 place-items-center rounded-[15px] bg-primary text-primary-foreground"><ShoppingBasket size={22}/></span>
        <span className="serif text-[22px] leading-none">Cartucopia</span>
      </Link>
      <h1 className="serif text-[40px] leading-[1.08] tracking-[-.04em] md:text-[52px]">{title}</h1>
      {updated && <p className="mt-3 text-[12px] text-muted-foreground">Last updated {updated}</p>}
      <div className="mt-8 space-y-7 text-[14px] leading-relaxed text-foreground [&_li]:mt-1.5 [&_ul]:list-disc [&_ul]:pl-5 [&_a]:font-semibold [&_a]:underline [&_a]:underline-offset-2">
        {children}
      </div>
    </div>
  </main>;
}

export function ContactLine() {
  return SUPPORT_EMAIL
    ? <p>Email <a href={`mailto:${SUPPORT_EMAIL}`}>{SUPPORT_EMAIL}</a> and a real person will write back, usually within two days.</p>
    : <p>A contact address is on its way here shortly.</p>;
}
