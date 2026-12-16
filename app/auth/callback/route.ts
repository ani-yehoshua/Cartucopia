import { NextResponse, type NextRequest } from "next/server";
import type { EmailOtpType } from "@supabase/supabase-js";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

function safeNext(value: string | null): string {
    if (!value || !value.startsWith("/") || value.startsWith("//")) return "/";
    return value;
}

// Magic-link sign-in: Supabase sends people here from the sign-in email.
// Handles both the PKCE `code` link and the `token_hash` link styles.
export async function GET(req: NextRequest) {
    const url = req.nextUrl;
    const next = safeNext(url.searchParams.get("next"));
    const code = url.searchParams.get("code");
    const tokenHash = url.searchParams.get("token_hash");
    const type = url.searchParams.get("type") as EmailOtpType | null;

    const supabase = await createSupabaseServerClient();
    if (code) {
        const { error } = await supabase.auth.exchangeCodeForSession(code);
        // A link opened on a different device can't finish PKCE; the person
        // can still enter the code from the same email.
        if (error) console.error("Auth code exchange failed:", error.message);
    } else if (tokenHash && type) {
        const { error } = await supabase.auth.verifyOtp({
            token_hash: tokenHash,
            type,
        });
        if (error) console.error("Auth link verification failed:", error.message);
    }

    return NextResponse.redirect(new URL(next, url.origin));
}
