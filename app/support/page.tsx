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
      <li><strong>Removing, blocking or reporting a friend:</strong> on Friends, tap their name, or the ⋯ on a post or recipe, or the flag on a comment.</li>
      <li><strong>Deleting your account:</strong> Household → Account → Delete account. See <Link href="/privacy">Privacy</Link> for exactly what is removed.</li>
    </ul></section>

    <section id="friends-rules"><h2 className="serif mb-2 text-[24px] leading-tight">Friends rules</h2>
      <p>Friends is for sharing meals and recipes with people you know. By using it you agree to keep it kind. There is no tolerance for:</p>
      <ul>
        <li>harassment, bullying, threats or hate</li>
        <li>sexual or graphic content</li>
        <li>spam, scams, or anything illegal</li>
      </ul>
      <p>Anyone can report a post, comment, recipe or account, and block the person who shared it. We review reports within 24 hours, remove content that breaks these rules, and remove accounts that keep breaking them.</p>
    </section>
  </SitePage>;
}
