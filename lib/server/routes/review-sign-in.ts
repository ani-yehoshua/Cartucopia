import "server-only";
import { createHash, timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/admin";

/**
 * App Review sign-in. Apple's reviewers need an account they can open, but
 * they can't read a sign-in email. When APP_REVIEW_EMAIL and APP_REVIEW_CODE
 * (10 digits) are set, that one address can sign in with that fixed code: this
 * returns a one-time sign-in token the app exchanges like a normal email link.
 * With either unset, or for any other address, it answers 404 like any wrong code.
 */
const digest = (value: string) => createHash("sha256").update(value).digest();

export async function POST(req: NextRequest) {
  const reviewEmail = process.env.APP_REVIEW_EMAIL?.trim().toLowerCase();
  const reviewCode = process.env.APP_REVIEW_CODE?.trim();
  const notFound = () => NextResponse.json({ error: "Not found." }, { status: 404 });
  if (!reviewEmail || !reviewCode || !/^\d{10}$/.test(reviewCode)) return notFound();

  const body = (await req.json().catch(() => null)) as { email?: unknown; code?: unknown } | null;
  const email = typeof body?.email === "string" ? body.email.trim().toLowerCase() : "";
  const code = typeof body?.code === "string" ? body.code.trim() : "";
  // Compare digests so the check takes the same time whatever was typed.
  const emailMatches = timingSafeEqual(digest(email), digest(reviewEmail));
  const codeMatches = timingSafeEqual(digest(code), digest(reviewCode));
  if (!emailMatches || !codeMatches) return notFound();

  const { data, error } = await createSupabaseAdminClient().auth.admin.generateLink({ type: "magiclink", email: reviewEmail });
  if (error || !data.properties?.hashed_token) {
    console.error("Review sign-in failed:", error?.message);
    return NextResponse.json({ error: "Sign-in is unavailable right now." }, { status: 500 });
  }
  return NextResponse.json({ tokenHash: data.properties.hashed_token }, { headers: { "Cache-Control": "no-store" } });
}
