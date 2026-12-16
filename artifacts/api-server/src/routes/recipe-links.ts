import { randomUUID } from "node:crypto";
import { Router, type IRouter } from "express";
import { ai } from "@workspace/integrations-gemini-ai";
import { ImportRecipeLinkBody, ImportRecipeLinkResponse, UploadMealPhotoBody, UploadMealPhotoResponse } from "@workspace/api-zod";
import { objectStorageClient } from "../lib/objectStorage";
import {
  captionFromMeta, detectPlatform, extractJsonLdRecipe, guessMealCategory, handleFromUrl,
  LinkError, looksLikeRecipeText, parsePublicUrl, readMetaTags, safeFetch,
  type LinkRecipe, type Platform,
} from "../lib/recipe-link";

/**
 * Turns a pasted recipe link into an editable dinner.
 *
 * Order of preference: schema.org Recipe JSON-LD on the page, then the post caption
 * (TikTok/YouTube oEmbed, or Open Graph tags) read by AI. We never sign in to social
 * platforms, download videos or transcribe audio. When nothing useful can be read we
 * still answer 200 with status "unreadable" so the app can open a manual form with
 * the link attached.
 */
const router: IRouter = Router();
const windows = new Map<string, { count: number; resetAt: number }>();

function allowImport(key: string): boolean {
  const now = Date.now();
  const window = windows.get(key);
  if (!window || window.resetAt <= now) {
    if (windows.size > 5_000) for (const [k, w] of windows) if (w.resetAt <= now) windows.delete(k);
    windows.set(key, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return true;
  }
  if (window.count >= 15) return false;
  window.count += 1;
  return true;
}

const PLATFORM_NAMES: Record<Platform, string> = { tiktok: "TikTok", instagram: "Instagram", youtube: "YouTube", web: "that site" };

interface OEmbed {
  title?: string;
  author_name?: string;
  author_url?: string;
  author_unique_id?: string;
  thumbnail_url?: string;
}

async function readOEmbed(platform: Platform, url: URL): Promise<OEmbed | null> {
  const endpoint = platform === "tiktok"
    ? `https://www.tiktok.com/oembed?url=${encodeURIComponent(url.toString())}`
    : platform === "youtube"
      ? `https://www.youtube.com/oembed?format=json&url=${encodeURIComponent(url.toString())}`
      : null;
  if (!endpoint) return null;
  try {
    const page = await safeFetch(endpoint, { accept: "application/json", maxBytes: 300_000, timeoutMs: 6_000 });
    if (page.status !== 200) return null;
    const parsed = JSON.parse(page.body.toString("utf8")) as unknown;
    return parsed && typeof parsed === "object" ? parsed as OEmbed : null;
  } catch {
    return null;
  }
}

async function readCaptionWithAi(caption: string, hint: string): Promise<Partial<LinkRecipe> | null> {
  const response = await ai.models.generateContent({
    model: "gemini-3.8-flash",
    contents: [{
      role: "user",
      parts: [{
        text: `Below is the caption or description of a cooking post (${hint}). Pull out the recipe only if it is actually written there. Return one JSON object: {"title":"Garlic butter noodles","category":"entree","description":"One short sentence.","ingredients":["8 oz spaghetti"],"instructions":["Cook the pasta."],"prepMinutes":15}. category must be exactly breakfast, entree, soup, side, or snack. Keep quantities as written. Do not invent ingredients, steps, or times that are not in the text; use empty arrays and omit prepMinutes when they are missing. Ignore hashtags, links, sponsor notes and calls to follow.\n\nCaption:\n"""${caption.slice(0, 6_000)}"""`,
      }],
    }],
    config: { responseMimeType: "application/json" },
  });
  const text = (response.text ?? "").trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  const raw = JSON.parse(text) as Record<string, unknown>;
  if (!raw || typeof raw !== "object") return null;
  const list = (value: unknown, max: number) => Array.isArray(value)
    ? value.filter((item): item is string => typeof item === "string").map((item) => item.trim().slice(0, max)).filter(Boolean).slice(0, 80)
    : [];
  const prep = typeof raw.prepMinutes === "number" && Number.isInteger(raw.prepMinutes) && raw.prepMinutes >= 1 && raw.prepMinutes <= 600 ? raw.prepMinutes : undefined;
  return {
    title: typeof raw.title === "string" ? raw.title.trim().slice(0, 120) : "",
    description: typeof raw.description === "string" ? raw.description.trim().slice(0, 500) : "",
    ingredients: list(raw.ingredients, 200),
    instructions: list(raw.instructions ?? raw.steps, 1_000),
    ...(prep ? { prepMinutes: prep } : {}),
    ...(typeof raw.category === "string" ? { category: raw.category.trim().toLowerCase() } : {}),
  };
}

const IMAGE_TYPES: Record<string, string> = { "image/jpeg": "jpg", "image/png": "png", "image/webp": "webp" };

/** Saves photo bytes under the public search path and returns the app-relative URL. */
async function savePublicPhoto(body: Buffer, type: string, folder: string): Promise<string | undefined> {
  const searchPath = (process.env.PUBLIC_OBJECT_SEARCH_PATHS ?? "").split(",").map((p) => p.trim()).find(Boolean);
  const extension = IMAGE_TYPES[type];
  if (!searchPath || !extension) return undefined;
  const relative = `cartucopia/${folder}/${randomUUID()}.${extension}`;
  const fullPath = `${searchPath.startsWith("/") ? searchPath : `/${searchPath}`}/${relative}`;
  const [, bucketName, ...objectParts] = fullPath.split("/");
  await objectStorageClient.bucket(bucketName).file(objectParts.join("/")).save(body, {
    contentType: type,
    resumable: false,
    metadata: { cacheControl: "public, max-age=86400" },
  });
  return `/api/storage/public-objects/${relative}`;
}

/** Copies a remote recipe photo into App Storage so saved meals never depend on someone else's server. */
async function keepPhotoCopy(source: string): Promise<string | undefined> {
  try {
    const image = await safeFetch(source, { accept: "image/jpeg,image/png,image/webp", maxBytes: 5_000_000, timeoutMs: 8_000 });
    const type = image.contentType.split(";")[0].trim();
    if (image.status !== 200 || !IMAGE_TYPES[type] || image.body.length < 500) return undefined;
    return await savePublicPhoto(image.body, type, "imported-recipes");
  } catch {
    return undefined;
  }
}

/** Magic-byte check so only real JPEG/PNG/WebP files are stored. */
function sniffImageType(body: Buffer): string | undefined {
  if (body.length > 3 && body[0] === 0xff && body[1] === 0xd8 && body[2] === 0xff) return "image/jpeg";
  if (body.length > 8 && body.subarray(0, 8).equals(Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]))) return "image/png";
  if (body.length > 12 && body.toString("ascii", 0, 4) === "RIFF" && body.toString("ascii", 8, 12) === "WEBP") return "image/webp";
  return undefined;
}

router.post("/meals/photo", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Please sign in to add meal photos." });
    return;
  }
  const parsed = UploadMealPhotoBody.safeParse(req.body);
  const body = parsed.success ? Buffer.from(parsed.data.imageData, "base64") : undefined;
  const type = body ? sniffImageType(body) : undefined;
  if (!parsed.success || !body || !type || type !== parsed.data.mimeType || body.length > 3_500_000) {
    res.status(400).json({ error: "Choose a JPEG, PNG, or WebP photo." });
    return;
  }
  if (!allowImport(`photo:${req.user.id}`)) {
    res.status(429).json({ error: "That's a lot of photos at once. Try again in a few minutes." });
    return;
  }
  try {
    const imageUrl = await savePublicPhoto(body, type, "meal-photos");
    if (!imageUrl) throw new Error("Photo storage is not configured");
    res.status(201).json(UploadMealPhotoResponse.parse({ imageUrl }));
  } catch (error) {
    req.log.error({ err: error }, "Meal photo save failed");
    res.status(500).json({ error: "We couldn't save that photo just now. Try again in a moment." });
  }
});

router.post("/meals/import-link", async (req, res): Promise<void> => {
  if (!req.isAuthenticated()) {
    res.status(401).json({ error: "Please sign in to import recipe links." });
    return;
  }
  const parsed = ImportRecipeLinkBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: "Paste a recipe link to get started." });
    return;
  }
  let url: URL;
  try {
    url = parsePublicUrl(parsed.data.url);
  } catch (error) {
    res.status(400).json({ error: error instanceof LinkError ? error.message : "That link can’t be imported." });
    return;
  }
  if (!allowImport(req.user.id)) {
    res.status(429).json({ error: "That’s a lot of links in a row. Give it a few minutes and try again." });
    return;
  }

  const platform = detectPlatform(url);
  const sourceUrl = url.toString();
  let recipe: LinkRecipe = { title: "", description: "", ingredients: [], instructions: [] };
  let creatorHandle = handleFromUrl(url, platform);
  let unreadableReason = "";

  try {
    const oembed = await readOEmbed(platform, url);
    if (oembed) {
      recipe.creatorName = oembed.author_name?.trim() || undefined;
      recipe.creatorUrl = oembed.author_url;
      recipe.imageSourceUrl = oembed.thumbnail_url;
      creatorHandle = oembed.author_unique_id || creatorHandle || (oembed.author_url ? handleFromUrl(new URL(oembed.author_url), platform) : undefined);
    }

    let caption = platform === "tiktok" ? (oembed?.title ?? "") : "";
    let pageTitle = platform === "youtube" ? (oembed?.title ?? "") : "";
    try {
      const page = await safeFetch(url);
      if (page.status >= 400) {
        unreadableReason = page.status === 404
          ? "That page couldn’t be found. It may have been removed."
          : `${PLATFORM_NAMES[platform] === "that site" ? "That site" : PLATFORM_NAMES[platform]} didn’t let us read this page — it may be private or need a sign-in.`;
      } else if (page.contentType.includes("html") || page.contentType === "") {
        const html = page.body.toString("utf8");
        const structured = extractJsonLdRecipe(html);
        const meta = readMetaTags(html);
        if (structured && (structured.ingredients.length || structured.instructions.length)) {
          recipe = { ...recipe, ...structured, creatorName: structured.creatorName ?? recipe.creatorName, imageSourceUrl: structured.imageSourceUrl ?? recipe.imageSourceUrl };
        } else {
          caption = caption || captionFromMeta(meta, platform);
          pageTitle = pageTitle || meta["og:title"] || meta["title"] || "";
        }
        recipe.siteName = recipe.siteName ?? meta["og:site_name"];
        recipe.imageSourceUrl = recipe.imageSourceUrl ?? meta["og:image"];
        if (!creatorHandle && platform !== "web") creatorHandle = handleFromUrl(page.url, platform);
      }
    } catch (error) {
      if (error instanceof LinkError && error.kind === "blocked") {
        res.status(400).json({ error: error.message });
        return;
      }
      if (!caption) unreadableReason = error instanceof LinkError ? error.message : "We couldn’t reach that page just now.";
    }

    if (!recipe.ingredients.length && !recipe.instructions.length && caption && looksLikeRecipeText(caption)) {
      try {
        const fromCaption = await readCaptionWithAi(caption, `${PLATFORM_NAMES[platform]} post${pageTitle ? ` titled "${pageTitle.slice(0, 120)}"` : ""}`);
        if (fromCaption) {
          recipe = {
            ...recipe,
            title: fromCaption.title || recipe.title,
            description: fromCaption.description || recipe.description,
            ingredients: fromCaption.ingredients ?? [],
            instructions: fromCaption.instructions ?? [],
            ...(fromCaption.prepMinutes ? { prepMinutes: fromCaption.prepMinutes } : {}),
            category: fromCaption.category ?? recipe.category,
          };
        }
      } catch (error) {
        req.log.warn({ err: error }, "Caption recipe extraction failed");
      }
    }
    if (!recipe.title) recipe.title = (pageTitle || "").replace(/\s*[|·–-]\s*(TikTok|Instagram|YouTube).*$/i, "").trim().slice(0, 120);
    if (!recipe.ingredients.length && !recipe.instructions.length && !unreadableReason) {
      unreadableReason = platform === "web"
        ? "We couldn’t find a written recipe on that page."
        : `The ${PLATFORM_NAMES[platform]} caption doesn’t include the recipe — it’s probably only in the video.`;
    }
  } catch (error) {
    req.log.error({ err: error }, "Recipe link import failed");
    unreadableReason = "We couldn’t read that link just now.";
  }

  const imageUrl = recipe.imageSourceUrl && (recipe.ingredients.length || recipe.instructions.length)
    ? await keepPhotoCopy(recipe.imageSourceUrl)
    : undefined;
  const found = recipe.ingredients.length > 0 || recipe.instructions.length > 0;
  const complete = recipe.ingredients.length > 0 && recipe.instructions.length > 0 && Boolean(recipe.title);
  const categories = new Set(["breakfast", "entree", "soup", "side", "snack"]);
  const category = recipe.category && categories.has(recipe.category) ? recipe.category : guessMealCategory(recipe.title, recipe.description);
  const safeLink = (value?: string) => {
    if (!value) return undefined;
    try {
      const link = new URL(value, sourceUrl);
      return link.protocol === "https:" || link.protocol === "http:" ? link.toString() : undefined;
    } catch {
      return undefined;
    }
  };

  const body = ImportRecipeLinkResponse.parse({
    status: complete ? "complete" : found ? "partial" : "unreadable",
    ...(unreadableReason ? { message: unreadableReason } : !complete && found ? { message: "We found some of the recipe. Fill in the rest before saving." } : {}),
    sourceUrl,
    platform,
    ...(recipe.siteName ? { siteName: recipe.siteName.slice(0, 80) } : {}),
    title: recipe.title.slice(0, 120),
    category,
    description: recipe.description.slice(0, 500),
    ingredients: recipe.ingredients,
    instructions: recipe.instructions,
    ...(recipe.prepMinutes ? { prepMinutes: recipe.prepMinutes } : {}),
    ...(imageUrl ? { imageUrl } : {}),
    ...(!imageUrl && safeLink(recipe.imageSourceUrl) ? { imageSourceUrl: safeLink(recipe.imageSourceUrl) } : {}),
    ...(recipe.creatorName ? { creatorName: recipe.creatorName.slice(0, 80) } : {}),
    ...(creatorHandle ? { creatorHandle: creatorHandle.replace(/^@/, "").slice(0, 60) } : {}),
    ...(safeLink(recipe.creatorUrl) ? { creatorUrl: safeLink(recipe.creatorUrl) } : {}),
    missingFields: [
      ...(recipe.ingredients.length ? [] : ["ingredients"]),
      ...(recipe.instructions.length ? [] : ["instructions"]),
      ...(recipe.prepMinutes ? [] : ["prepMinutes"]),
    ],
  });
  res.json(body);
});

export default router;
