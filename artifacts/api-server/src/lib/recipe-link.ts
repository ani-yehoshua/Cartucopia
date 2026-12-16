import { lookup as dnsLookup } from "node:dns";
import http from "node:http";
import https from "node:https";
import net from "node:net";

/**
 * Reading recipe links safely.
 *
 * Links come from people pasting whatever they found online, so every request is
 * treated as untrusted: http(s) only, default ports only, no private or internal
 * network addresses (checked on the resolved IP at connect time, so DNS tricks
 * can't swap in a private address), a strict timeout, and a response size cap.
 * Redirects are followed by hand so each hop is checked again.
 */

export class LinkError extends Error {
  readonly kind: "invalid" | "blocked" | "unreachable" | "too-large" | "not-supported";
  constructor(kind: LinkError["kind"], message: string) {
    super(message);
    this.kind = kind;
    this.name = "LinkError";
  }
}

export type Platform = "tiktok" | "instagram" | "youtube" | "web";

function ipv4ToNumber(ip: string): number {
  return ip.split(".").reduce((value, part) => (value << 8) + Number(part), 0) >>> 0;
}

const BLOCKED_V4: Array<[string, number]> = [
  ["0.0.0.0", 8], ["10.0.0.0", 8], ["100.64.0.0", 10], ["127.0.0.0", 8],
  ["169.254.0.0", 16], ["172.16.0.0", 12], ["192.0.0.0", 24], ["192.0.2.0", 24],
  ["192.168.0.0", 16], ["198.18.0.0", 15], ["198.51.100.0", 24], ["203.0.113.0", 24],
  ["224.0.0.0", 4], ["240.0.0.0", 4],
];

/** True for loopback, private, link-local, carrier-grade NAT, multicast and other non-public addresses. */
export function isBlockedAddress(address: string): boolean {
  const ip = address.replace(/^\[|\]$/g, "").split("%")[0];
  const family = net.isIP(ip);
  if (family === 4) {
    const value = ipv4ToNumber(ip);
    return BLOCKED_V4.some(([base, bits]) => {
      const mask = bits === 0 ? 0 : (~0 << (32 - bits)) >>> 0;
      return (value & mask) === (ipv4ToNumber(base) & mask);
    });
  }
  if (family === 6) {
    const lower = ip.toLowerCase();
    if (lower === "::" || lower === "::1") return true;
    const mapped = lower.match(/^::ffff:(?:0:)?(\d+\.\d+\.\d+\.\d+)$/);
    if (mapped) return isBlockedAddress(mapped[1]);
    const hexMapped = lower.match(/^::ffff:([0-9a-f]{1,4}):([0-9a-f]{1,4})$/);
    if (hexMapped) {
      const high = parseInt(hexMapped[1], 16);
      const low = parseInt(hexMapped[2], 16);
      return isBlockedAddress(`${high >> 8}.${high & 255}.${low >> 8}.${low & 255}`);
    }
    const first = parseInt(lower.split(":")[0] || "0", 16);
    if ((first & 0xfe00) === 0xfc00) return true; // unique local fc00::/7
    if ((first & 0xffc0) === 0xfe80) return true; // link-local fe80::/10
    if ((first & 0xff00) === 0xff00) return true; // multicast
    if (lower.startsWith("64:ff9b:") || lower.startsWith("2001:db8:") || lower.startsWith("100::")) return true;
    return false;
  }
  return true;
}

const BLOCKED_HOSTNAMES = /(^|\.)(localhost|local|internal|intranet|lan|home|corp|localdomain)$/i;

/** Parses and checks a pasted link. Accepts bare domains ("example.com/recipe") by assuming https. */
export function parsePublicUrl(raw: string): URL {
  const trimmed = raw.trim();
  if (!trimmed) throw new LinkError("invalid", "Paste a recipe link to get started.");
  const withScheme = /^[a-z][a-z0-9+.-]*:/i.test(trimmed) ? trimmed : `https://${trimmed}`;
  let url: URL;
  try {
    url = new URL(withScheme);
  } catch {
    throw new LinkError("invalid", "That doesn’t look like a web link. Try copying it again.");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new LinkError("invalid", "Only web links (http or https) can be imported.");
  }
  if (url.username || url.password) throw new LinkError("invalid", "Links with sign-in details can’t be imported.");
  if (url.port && url.port !== "80" && url.port !== "443") {
    throw new LinkError("blocked", "That link uses an unusual port, so we can’t open it.");
  }
  const host = url.hostname.replace(/^\[|\]$/g, "");
  if (!host || BLOCKED_HOSTNAMES.test(host) || (!net.isIP(host) && !host.includes("."))) {
    throw new LinkError("blocked", "That link points to a private address, so we can’t open it.");
  }
  if (net.isIP(host) && isBlockedAddress(host)) {
    throw new LinkError("blocked", "That link points to a private address, so we can’t open it.");
  }
  url.hash = "";
  return url;
}

/** True when every resolved address is public, so the connection may go ahead. */
export function resolvedAddressesArePublic(addresses: Array<{ address: string }>): boolean {
  return addresses.length > 0 && addresses.every((entry) => !isBlockedAddress(entry.address));
}

/** DNS lookup that refuses to connect to non-public addresses. */
function guardedLookup(
  hostname: string,
  options: unknown,
  callback: (err: NodeJS.ErrnoException | null, address: string | Array<{ address: string; family: number }>, family?: number) => void,
): void {
  const opts = (typeof options === "object" && options ? options : {}) as { all?: boolean; family?: number };
  dnsLookup(hostname, { all: true, family: opts.family }, (err, addresses) => {
    if (err) return callback(err, "", 0);
    const list = addresses as Array<{ address: string; family: number }>;
    if (!resolvedAddressesArePublic(list)) {
      const blocked = new LinkError("blocked", "That link points to a private address, so we can’t open it.") as NodeJS.ErrnoException;
      blocked.code = "EBLOCKED";
      return callback(blocked, "", 0);
    }
    if (opts.all) return callback(null, list);
    callback(null, list[0].address, list[0].family);
  });
}

export interface FetchedPage {
  url: URL;
  status: number;
  contentType: string;
  body: Buffer;
}

export interface SafeFetchOptions {
  maxBytes?: number;
  timeoutMs?: number;
  accept?: string;
  maxRedirects?: number;
}

const USER_AGENT = "Mozilla/5.0 (compatible; CartucopiaRecipeReader/1.0; +https://replit.com)";

function requestOnce(url: URL, options: Required<SafeFetchOptions>): Promise<{ status: number; headers: http.IncomingHttpHeaders; body: Buffer }> {
  return new Promise((resolve, reject) => {
    const client = url.protocol === "https:" ? https : http;
    const req = client.request(url, {
      method: "GET",
      lookup: guardedLookup as unknown as typeof dnsLookup,
      headers: { "user-agent": USER_AGENT, accept: options.accept, "accept-language": "en-US,en;q=0.8" },
      timeout: options.timeoutMs,
    }, (res) => {
      const status = res.statusCode ?? 0;
      if (status >= 300 && status < 400) {
        res.resume();
        resolve({ status, headers: res.headers, body: Buffer.alloc(0) });
        return;
      }
      const declared = Number(res.headers["content-length"] ?? 0);
      if (declared > options.maxBytes) {
        res.destroy();
        reject(new LinkError("too-large", "That page is too large to read."));
        return;
      }
      const chunks: Buffer[] = [];
      let size = 0;
      res.on("data", (chunk: Buffer) => {
        size += chunk.length;
        if (size > options.maxBytes) {
          res.destroy();
          reject(new LinkError("too-large", "That page is too large to read."));
          return;
        }
        chunks.push(chunk);
      });
      res.on("end", () => resolve({ status, headers: res.headers, body: Buffer.concat(chunks) }));
      res.on("error", reject);
    });
    const deadline = setTimeout(() => req.destroy(new LinkError("unreachable", "That site took too long to answer.")), options.timeoutMs);
    req.on("timeout", () => req.destroy(new LinkError("unreachable", "That site took too long to answer.")));
    req.on("error", (error) => {
      clearTimeout(deadline);
      if (error instanceof LinkError) reject(error);
      else if ((error as NodeJS.ErrnoException).code === "EBLOCKED") reject(new LinkError("blocked", "That link points to a private address, so we can’t open it."));
      else reject(new LinkError("unreachable", "We couldn’t reach that site just now."));
    });
    req.on("close", () => clearTimeout(deadline));
    req.end();
  });
}

/** Fetches a public URL with SSRF protection, manual redirects, a timeout and a size cap. */
export async function safeFetch(input: string | URL, options: SafeFetchOptions = {}): Promise<FetchedPage> {
  const settings: Required<SafeFetchOptions> = {
    maxBytes: options.maxBytes ?? 2_500_000,
    timeoutMs: options.timeoutMs ?? 8_000,
    accept: options.accept ?? "text/html,application/xhtml+xml,application/json;q=0.9,*/*;q=0.5",
    maxRedirects: options.maxRedirects ?? 4,
  };
  let url = typeof input === "string" ? parsePublicUrl(input) : parsePublicUrl(input.toString());
  for (let hop = 0; hop <= settings.maxRedirects; hop += 1) {
    const response = await requestOnce(url, settings);
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.location;
      if (!location) throw new LinkError("unreachable", "That link didn’t lead anywhere.");
      url = parsePublicUrl(new URL(location, url).toString());
      continue;
    }
    return {
      url,
      status: response.status,
      contentType: String(response.headers["content-type"] ?? "").toLowerCase(),
      body: response.body,
    };
  }
  throw new LinkError("unreachable", "That link redirected too many times.");
}

export function detectPlatform(url: URL): Platform {
  const host = url.hostname.toLowerCase().replace(/^www\.|^m\./, "");
  if (host === "tiktok.com" || host.endsWith(".tiktok.com")) return "tiktok";
  if (host === "instagram.com" || host.endsWith(".instagram.com") || host === "instagr.am") return "instagram";
  if (host === "youtube.com" || host.endsWith(".youtube.com") || host === "youtu.be") return "youtube";
  return "web";
}

/** Best-guess creator handle from a social link, e.g. tiktok.com/@cook/video/1 → "cook". */
export function handleFromUrl(url: URL, platform: Platform): string | undefined {
  const segments = url.pathname.split("/").filter(Boolean);
  if (platform === "tiktok" || platform === "youtube") {
    const at = segments.find((segment) => segment.startsWith("@"));
    return at ? decodeURIComponent(at.slice(1)) : undefined;
  }
  if (platform === "instagram") {
    const first = segments[0];
    if (first && !["p", "reel", "reels", "tv", "stories", "explore"].includes(first)) return decodeURIComponent(first);
  }
  return undefined;
}

const ENTITIES: Record<string, string> = { amp: "&", lt: "<", gt: ">", quot: "\"", apos: "'", nbsp: " ", "#39": "'" };

export function decodeEntities(value: string): string {
  return value.replace(/&(#x[0-9a-f]+|#\d+|[a-z]+\d*);/gi, (match, code: string) => {
    const lower = code.toLowerCase();
    if (lower.startsWith("#x")) return String.fromCodePoint(parseInt(lower.slice(2), 16));
    if (lower.startsWith("#")) return String.fromCodePoint(Number(lower.slice(1)));
    return ENTITIES[lower] ?? match;
  });
}

function cleanText(value: unknown, max = 1_000): string {
  if (typeof value !== "string") return "";
  return decodeEntities(value.replace(/<[^>]*>/g, " ")).replace(/\s+/g, " ").trim().slice(0, max);
}

/** Reads <meta property="og:*"> / name="*" tags into a simple map (first value wins). */
export function readMetaTags(html: string): Record<string, string> {
  const tags: Record<string, string> = {};
  for (const match of html.matchAll(/<meta\b[^>]*>/gi)) {
    const tag = match[0];
    const key = tag.match(/\b(?:property|name|itemprop)\s*=\s*["']([^"']+)["']/i)?.[1]?.toLowerCase();
    const content = tag.match(/\bcontent\s*=\s*"([^"]*)"/i)?.[1] ?? tag.match(/\bcontent\s*=\s*'([^']*)'/i)?.[1];
    if (key && content !== undefined && tags[key] === undefined) tags[key] = decodeEntities(content).trim();
  }
  const title = html.match(/<title[^>]*>([\s\S]*?)<\/title>/i)?.[1];
  if (title && tags["title"] === undefined) tags["title"] = cleanText(title, 200);
  return tags;
}

export interface LinkRecipe {
  title: string;
  description: string;
  ingredients: string[];
  instructions: string[];
  prepMinutes?: number;
  imageSourceUrl?: string;
  creatorName?: string;
  creatorUrl?: string;
  category?: string;
  siteName?: string;
}

/** Converts an ISO-8601 duration like PT1H15M to whole minutes. */
export function isoDurationMinutes(value: unknown): number | undefined {
  if (typeof value !== "string") return undefined;
  const match = value.trim().match(/^P(?:(\d+(?:\.\d+)?)D)?(?:T(?:(\d+(?:\.\d+)?)H)?(?:(\d+(?:\.\d+)?)M)?(?:(\d+(?:\.\d+)?)S)?)?$/i);
  if (!match) return undefined;
  const [, days, hours, minutes, seconds] = match;
  const total = Number(days ?? 0) * 1440 + Number(hours ?? 0) * 60 + Number(minutes ?? 0) + Number(seconds ?? 0) / 60;
  const rounded = Math.round(total);
  return rounded >= 1 && rounded <= 600 ? rounded : undefined;
}

function hasType(node: Record<string, unknown>, type: string): boolean {
  const value = node["@type"];
  const types = Array.isArray(value) ? value : [value];
  return types.some((entry) => typeof entry === "string" && entry.toLowerCase().replace(/^schema:/, "") === type.toLowerCase());
}

function findRecipeNode(value: unknown, depth = 0): Record<string, unknown> | null {
  if (!value || typeof value !== "object" || depth > 6) return null;
  if (Array.isArray(value)) {
    for (const entry of value) {
      const found = findRecipeNode(entry, depth + 1);
      if (found) return found;
    }
    return null;
  }
  const node = value as Record<string, unknown>;
  if (hasType(node, "Recipe")) return node;
  for (const key of ["@graph", "mainEntity", "mainEntityOfPage", "itemListElement", "item"]) {
    const found = findRecipeNode(node[key], depth + 1);
    if (found) return found;
  }
  return null;
}

function imageFrom(value: unknown): string | undefined {
  if (!value) return undefined;
  if (typeof value === "string") return value;
  if (Array.isArray(value)) {
    for (const entry of value) {
      const found = imageFrom(entry);
      if (found) return found;
    }
    return undefined;
  }
  if (typeof value === "object") {
    const node = value as Record<string, unknown>;
    return imageFrom(node.url ?? node.contentUrl ?? node["@id"]);
  }
  return undefined;
}

function nameFrom(value: unknown): { name?: string; url?: string } {
  if (!value) return {};
  if (typeof value === "string") return { name: cleanText(value, 120) };
  if (Array.isArray(value)) return nameFrom(value[0]);
  if (typeof value === "object") {
    const node = value as Record<string, unknown>;
    return { name: cleanText(node.name, 120) || undefined, url: typeof node.url === "string" ? node.url : undefined };
  }
  return {};
}

function instructionsFrom(value: unknown, depth = 0): string[] {
  if (!value || depth > 4) return [];
  if (typeof value === "string") {
    const text = cleanText(value.replace(/<\/(p|li)>|<br\s*\/?>/gi, "\n"), 20_000);
    const raw = value.includes("<") ? value.replace(/<\/(p|li)>|<br\s*\/?>/gi, "\n") : value;
    const lines = raw.split(/\n+/).map((line) => cleanText(line)).filter(Boolean);
    return lines.length > 1 ? lines : text ? [text] : [];
  }
  if (Array.isArray(value)) return value.flatMap((entry) => instructionsFrom(entry, depth + 1));
  if (typeof value === "object") {
    const node = value as Record<string, unknown>;
    if (hasType(node, "HowToSection") || Array.isArray(node.itemListElement)) {
      return instructionsFrom(node.itemListElement, depth + 1);
    }
    const text = cleanText(node.text ?? node.name ?? node.description);
    return text ? [text] : [];
  }
  return [];
}

function parseJsonLoose(text: string): unknown {
  const trimmed = text.trim().replace(/^<!\[CDATA\[|\]\]>$/g, "").trim();
  try {
    return JSON.parse(trimmed);
  } catch {
    // Some sites leave raw newlines inside strings; collapse them and try once more.
    try {
      return JSON.parse(trimmed.replace(/[\r\n\t]+/g, " "));
    } catch {
      return null;
    }
  }
}

const CATEGORY_WORDS: Array<[string, RegExp]> = [
  ["breakfast", /breakfast|brunch|pancake|waffle|oatmeal|granola|muffin|omelet|frittata/i],
  ["soup", /soup|stew|chowder|broth|bisque|chili/i],
  ["side", /side|salad|slaw|roasted vegetables|fries/i],
  ["snack", /snack|appetizer|dessert|cookie|bar|dip|smoothie|bite/i],
];

export function guessMealCategory(...texts: Array<string | undefined>): "breakfast" | "entree" | "soup" | "side" | "snack" {
  const text = texts.filter(Boolean).join(" ");
  for (const [category, pattern] of CATEGORY_WORDS) if (pattern.test(text)) return category as "breakfast" | "soup" | "side" | "snack";
  return "entree";
}

/** Reads the first schema.org Recipe found in the page's JSON-LD blocks. */
export function extractJsonLdRecipe(html: string): LinkRecipe | null {
  for (const match of html.matchAll(/<script\b[^>]*type\s*=\s*["']application\/ld\+json["'][^>]*>([\s\S]*?)<\/script>/gi)) {
    const root = parseJsonLoose(match[1]);
    const node = findRecipeNode(root);
    if (!node) continue;
    // Yoast-style pages link the author and publisher by @id elsewhere in the @graph.
    const byId = new Map<string, unknown>();
    const graph = Array.isArray(root) ? root : (root as Record<string, unknown> | null)?.["@graph"];
    if (Array.isArray(graph)) for (const entry of graph) {
      const id = entry && typeof entry === "object" ? (entry as Record<string, unknown>)["@id"] : undefined;
      if (typeof id === "string") byId.set(id, entry);
    }
    const resolve = (value: unknown): unknown => {
      const ref = Array.isArray(value) ? value[0] : value;
      if (ref && typeof ref === "object") {
        const id = (ref as Record<string, unknown>)["@id"];
        if (typeof id === "string" && !(ref as Record<string, unknown>).name && byId.has(id)) return byId.get(id);
      }
      return value;
    };
    const ingredients = (Array.isArray(node.recipeIngredient) ? node.recipeIngredient : Array.isArray(node.ingredients) ? node.ingredients : [])
      .map((item: unknown) => cleanText(item, 200))
      .filter(Boolean)
      .slice(0, 80);
    const instructions = instructionsFrom(node.recipeInstructions).slice(0, 80);
    const author = nameFrom(resolve(node.author ?? node.creator));
    const publisher = nameFrom(resolve(node.publisher));
    const prep = isoDurationMinutes(node.totalTime)
      ?? (() => {
        const sum = (isoDurationMinutes(node.prepTime) ?? 0) + (isoDurationMinutes(node.cookTime) ?? 0);
        return sum >= 1 && sum <= 600 ? sum : undefined;
      })();
    const recipeCategory = Array.isArray(node.recipeCategory) ? node.recipeCategory.join(" ") : cleanText(node.recipeCategory);
    const title = cleanText(node.name ?? node.headline, 120);
    return {
      title,
      description: cleanText(node.description, 500),
      ingredients,
      instructions,
      ...(prep ? { prepMinutes: prep } : {}),
      ...(imageFrom(node.image) ? { imageSourceUrl: imageFrom(node.image) } : {}),
      ...(author.name ? { creatorName: author.name } : {}),
      ...(author.url ? { creatorUrl: author.url } : {}),
      ...(publisher.name ? { siteName: publisher.name } : {}),
      category: guessMealCategory(String(recipeCategory ?? ""), title),
    };
  }
  return null;
}

/**
 * The text we hand to AI when there's no structured recipe: the post caption or
 * page description plus its title. Returns "" when there's nothing worth reading.
 */
export function captionFromMeta(meta: Record<string, string>, platform: Platform): string {
  const description = meta["og:description"] ?? meta["description"] ?? meta["twitter:description"] ?? "";
  // Instagram prefixes captions with "123 likes, 4 comments - handle on March 3, 2026: "
  const caption = platform === "instagram"
    ? description.replace(/^[\d,.\sKkMm]+likes?,\s*[\d,.\sKkMm]+comments?\s*-\s*[^:]{1,80}:\s*/i, "").replace(/^"|"\.?$/g, "")
    : description;
  return caption.trim();
}

/** True when there's enough text that a recipe might be in it (a few lines or a list of foods). */
export function looksLikeRecipeText(text: string): boolean {
  if (text.length < 40) return false;
  const signals = (text.match(/\b(cup|cups|tbsp|tsp|tablespoons?|teaspoons?|grams?|g\b|oz|lb|cloves?|ingredients?|recipe|bake|cook|stir|simmer|chop|mix|add|serve|oven|pan)\b/gi) ?? []).length;
  return signals >= 2;
}
