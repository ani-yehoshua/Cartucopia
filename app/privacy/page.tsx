import type { Metadata } from 'next';
import { ContactLine, SitePage } from '@/components/site-page';

export const metadata: Metadata = { title: 'Privacy · Cartucopia' };

export default function PrivacyPage() {
  return <SitePage title="Your privacy." updated="December 26, 2026">
    <p>Cartucopia is a kitchen app for your household: pantry, meals, groceries, and spending. This page says plainly what it keeps, who helps run it, and how to take it all back. It covers the Cartucopia app for iPhone and this website.</p>

    <section><h2 className="serif mb-2 text-[24px] leading-tight">What Cartucopia keeps</h2><ul>
      <li><strong>Your account:</strong> your email address, used to send sign-in codes. No passwords.</li>
      <li><strong>Your kitchen:</strong> pantry items, saved meals, grocery lists, budgets, spending you record, savings goals, and weekly recaps. It is shared with the people in your household and no one else.</li>
      <li><strong>Photos you choose to keep:</strong> meal photos you add, receipt copies when you tick “Keep a copy”, and meal posts you share with friends. Receipt photos are read and then let go unless you keep a copy.</li>
      <li><strong>Friends:</strong> your username, display name, friend connections, and what you share with them: meal posts, comments, reactions, recipes, and challenges. Friends-only; there are no public profiles. You can remove or block anyone, and delete comments on your own posts.</li>
      <li><strong>Reports:</strong> if you report a friend’s post, comment, recipe or account, we keep the report, a copy of what was reported, and who sent it, so we can look into it. The person you report isn’t told who reported them.</li>
    </ul></section>

    <section><h2 className="serif mb-2 text-[24px] leading-tight">What it never does</h2><ul>
      <li>No ads, no selling or renting your information, and no tracking you across other apps or websites.</li>
      <li>No bank connection. Savings goals are motivational; no money moves.</li>
      <li>Nothing to buy inside the app.</li>
    </ul></section>

    <section><h2 className="serif mb-2 text-[24px] leading-tight">Who helps run it</h2><ul>
      <li><strong>Supabase</strong> stores your account, kitchen, and photos (servers in the United States).</li>
      <li><strong>Vercel</strong> runs the website and the app’s server. On this website, Vercel Web Analytics counts page visits without cookies; the iPhone app doesn’t include it.</li>
      <li><strong>Resend</strong> delivers household invites when you type someone’s email to invite them. Their address is used to send that one email and isn’t stored by Cartucopia.</li>
      <li><strong>Google Gemini</strong> reads grocery, receipt, and recipe photos, recipe links, and your food list when you ask for meal ideas. Only what you chose is sent; Cartucopia doesn’t add your name, email, or household. In the app it asks before the first time, and you can turn it off in Account.</li>
    </ul></section>

    <section><h2 className="serif mb-2 text-[24px] leading-tight">Deleting your account</h2>
      <p>In the app, open <strong>Household → Account → Delete account</strong>. Your sign-in and everything that is only yours (friends, meal posts, comments, kept photos) is deleted right away. A household you share stays with the other members; if you are the last one, the whole kitchen is deleted too. Signing out alone keeps your kitchen safe for next time.</p>
    </section>

    <section><h2 className="serif mb-2 text-[24px] leading-tight">Age</h2><p>Cartucopia is for adults running a household. You need to be 18 or older to use it, and it isn’t directed at children.</p></section>

    <section><h2 className="serif mb-2 text-[24px] leading-tight">Questions</h2><ContactLine/><p>If this policy changes, the date at the top changes with it.</p></section>
  </SitePage>;
}
