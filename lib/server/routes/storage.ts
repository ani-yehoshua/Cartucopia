import "server-only";
import { route } from "@/lib/server/http";
import { publicPhotoUrl } from "@/lib/server/storage";

const STARTER_PREFIX = "cartucopia/starter-recipes/";

/**
 * GET /storage/public-objects/*
 *
 * Public app photos: starter recipe photos ship in public/starter-recipes;
 * imported recipe photos and people's own meal photos live in the public
 * Supabase bucket. Both are redirects, so no photo passes through a function.
 */
export const getPublicObject = route(async (req, res): Promise<void> => {
  const raw = req.params.filePath;
  const filePath = Array.isArray(raw) ? raw.join("/") : raw;
  const segments = typeof filePath === "string" ? filePath.split("/") : [];
  if (!filePath || segments.some((segment) => segment === "" || segment === "." || segment === "..")) {
    res.status(400).json({ error: "Invalid file path" });
    return;
  }
  res.setHeader("Cache-Control", "public, max-age=86400");
  if (filePath.startsWith(STARTER_PREFIX)) {
    res.redirect(`/starter-recipes/${filePath.slice(STARTER_PREFIX.length)}`);
    return;
  }
  res.redirect(publicPhotoUrl(filePath));
});
