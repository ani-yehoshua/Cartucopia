export { extractRecipePhoto as POST } from "@/lib/server/routes/pantry";

export const dynamic = "force-dynamic";
// Gemini photo reads can take a while.
export const maxDuration = 120;
