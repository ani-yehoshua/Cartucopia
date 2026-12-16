import type { NextRequest } from "next/server";
import { updateSession } from "@/lib/supabase/proxy";

export async function proxy(req: NextRequest) {
    return await updateSession(req);
}

export const config = {
    matcher: [
        // Everything except static assets and image files.
        "/((?!_next/static|_next/image|favicon.ico|favicon.svg|robots.txt|sw.js|manifest.webmanifest|.*\\.(?:svg|png|jpg|jpeg|gif|webp)$).*)",
    ],
};
