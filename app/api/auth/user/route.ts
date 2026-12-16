import { GetCurrentAuthUserResponse } from "@/lib/api/zod";
import { getAuthUser } from "@/lib/server/auth";

export const dynamic = "force-dynamic";

export async function GET() {
    const user = await getAuthUser();
    return Response.json(GetCurrentAuthUserResponse.parse({ user }), {
        headers: { "Cache-Control": "private, no-store" },
    });
}
