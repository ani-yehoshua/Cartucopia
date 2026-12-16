/**
 * App Store guideline 5.1.2(i): before anything goes to a third-party AI, say
 * what is sent and to whom, and ask. This runs at the moment someone first
 * uses an AI feature, so nothing is sent until they say yes. Saying no keeps
 * everything else working; the question comes back next time they try.
 */
import { useEffect, useState } from 'react';
import { Sparkles } from 'lucide-react';
import { BottomSheet } from '@/components/bottom-sheet';
import { setRequestGate } from '@/lib/api/client';
import { hasAiConsent, setAiConsent } from '@/lib/platform';

// Every endpoint that passes a photo, link, or list to Google Gemini.
const AI_PATHS = new Set([
  '/api/pantry/scan',
  '/api/receipts/scan',
  '/api/meals/import-photo',
  '/api/meals/import-link',
  '/api/meals/suggest',
  '/api/meals/remix',
]);


let ask: (() => Promise<boolean>) | null = null;

export function installAiConsentGate() {
  setRequestGate(async (path, method) => {
    if (method !== 'POST' || !AI_PATHS.has(path) || hasAiConsent()) return;
    if (ask && await ask()) { setAiConsent(true); return; }
    throw new Error('Nothing was sent. Photo and link reading needs your OK first; you can still add things by hand.');
  });
}

export function AiConsentHost() {
  const [pending, setPending] = useState<((allowed: boolean) => void) | null>(null);
  useEffect(() => {
    ask = () => new Promise<boolean>((resolve) => setPending(() => resolve));
    return () => { ask = null; };
  }, []);
  if (!pending) return null;
  const answer = (allowed: boolean) => { pending(allowed); setPending(null); };
  return <BottomSheet title="Let Cartucopia read this for you?" onClose={() => answer(false)}>
    <div className="space-y-3 text-[13px] leading-relaxed text-foreground" data-testid="sheet-ai-consent">
      <p className="flex items-start gap-2.5"><span className="mt-0.5 grid h-8 w-8 shrink-0 place-items-center rounded-xl bg-secondary" aria-hidden="true"><Sparkles size={15}/></span>
        <span>To read grocery and receipt photos, recipe photos and links, and to suggest meals from your pantry, Cartucopia sends what you chose to <strong>Google Gemini</strong>, an AI service run by Google.</span></p>
      <ul className="list-disc space-y-1 pl-5 text-[12px] text-muted-foreground">
        <li>Only the photo, link, or food list you pick is sent. Cartucopia doesn’t add your name, email, or household to it.</li>
        <li>Google processes it to send back the reading, under Google’s Gemini API terms.</li>
        <li>You can turn this off any time in Account.</li>
      </ul>
      <div className="flex flex-wrap gap-2 pt-1">
        <button type="button" onClick={() => answer(true)} className="bouncy inline-flex min-h-11 flex-1 items-center justify-center rounded-full bg-primary px-5 text-sm font-semibold text-primary-foreground" data-testid="button-ai-consent-allow">Allow</button>
        <button type="button" onClick={() => answer(false)} className="inline-flex min-h-11 flex-1 items-center justify-center rounded-full border border-border bg-card px-5 text-sm font-semibold text-foreground" data-testid="button-ai-consent-decline">Not now</button>
      </div>
    </div>
  </BottomSheet>;
}
