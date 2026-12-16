import { NextResponse, type NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

// The App Store app runs its screens from the phone (capacitor://localhost on
// iOS, https://localhost on Android) and calls the API with a bearer token, so
// the API answers those origins. No cookies are involved for them.
const APP_ORIGINS = new Set(["capacitor://localhost", "https://localhost"]);

function corsHeaders(origin: string): Record<string, string> {
    return {
        "Access-Control-Allow-Origin": origin,
        "Access-Control-Allow-Methods": "GET, POST, PUT, PATCH, DELETE, OPTIONS",
        "Access-Control-Allow-Headers": "Authorization, Content-Type, Accept",
        "Access-Control-Max-Age": "86400",
        Vary: "Origin",
    };
}

export async function proxy(req: NextRequest) {
    const origin = req.headers.get("origin");
    const appOrigin =
        origin && APP_ORIGINS.has(origin) && req.nextUrl.pathname.startsWith("/api/")
            ? origin
            : null;
    if (appOrigin && req.method === "OPTIONS") {
        return new NextResponse(null, { status: 204, headers: corsHeaders(appOrigin) });
    }
    const response = await updateSession(req);
    if (appOrigin) {
        for (const [name, value] of Object.entries(corsHeaders(appOrigin))) response.headers.set(name, value);
    }
    return response;
}

export const config = {
    matcher: [
        // Everything except static assets and image files.
        "/((?!_next/static|_next/image|favicon.ico|favicon.svg|robots.txt|sw.js|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
    ],
};
