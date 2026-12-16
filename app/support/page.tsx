import type { Metadata } from 'next';
import Link from 'next/link';
import { ContactLine, SitePage } from '@/components/site-page';

export const metadata: Metadata = { title: 'Support · Cartucopia' };

export default function SupportPage() {
  return <SitePage title="Need a hand?">
    <section><h2 className="serif mb-2 text-[24px] leading-tight">Get in touch</h2><ContactLine/></section>

    <section><h2 className="serif mb-2 text-[24px] leading-tight">Quick answers</h2><ul>
      <li><strong>Signing in:</strong> enter your email and we send a 6-digit code. If a code has expired, ask for a new one.</li>
      <li><strong>Sharing a kitchen:</strong> open Household → Invite someone. Each invite works once and lasts seven days. Everyone signs in with their own email.</li>
      <li><strong>Changing your email:</strong> Household → Account → Email. Confirm the link we send to the new address.</li>
      <li><strong>Photo and link reading:</strong> in the iPhone app, turn it on or off in Household → Account.</li>
      <li><strong>Deleting your account:</strong> Household → Account → Delete account. See <Link href="/privacy">Privacy</Link> for exactly what is removed.</li>
    </ul></section>
  </SitePage>;
}
