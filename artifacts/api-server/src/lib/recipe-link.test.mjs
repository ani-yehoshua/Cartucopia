import test from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  captionFromMeta, detectPlatform, extractJsonLdRecipe, handleFromUrl, isBlockedAddress,
  isoDurationMinutes, LinkError, looksLikeRecipeText, parsePublicUrl, readMetaTags, resolvedAddressesArePublic,
} from "./recipe-link.ts";

const fixture = (name) => readFileSync(new URL(`./__fixtures__/${name}`, import.meta.url), "utf8");

test("reads a schema.org Recipe from a recipe site's JSON-LD", () => {
  const recipe = extractJsonLdRecipe(fixture("recipe-site.html"));
  assert.ok(recipe);
  assert.equal(recipe.title, "Lemony Chickpea Soup");
  assert.equal(recipe.description, "A bright, cozy soup & weeknight hero.");
  assert.deepEqual(recipe.ingredients, ["2 cans chickpeas, drained", "1 lemon, juiced", "4 cups vegetable broth"]);
  assert.deepEqual(recipe.instructions, [
    "Warm the broth in a large pot.",
    "Add the chickpeas and simmer 20 minutes.",
    "Finish with lemon juice.",
  ]);
  assert.equal(recipe.prepMinutes, 35);
  assert.equal(recipe.imageSourceUrl, "https://cdn.sunnykitchen.example/soup-large.jpg");
  assert.equal(recipe.creatorName, "Maya Ortiz");
  assert.equal(recipe.siteName, "Sunny Kitchen");
  assert.equal(recipe.category, "soup");
});

test("pages without a Recipe return nothing structured", () => {
  assert.equal(extractJsonLdRecipe(fixture("no-recipe.html")), null);
  assert.equal(looksLikeRecipeText(captionFromMeta(readMetaTags(fixture("no-recipe.html")), "web")), false);
});

test("an Instagram caption is pulled out of the Open Graph description", () => {
  const meta = readMetaTags(fixture("instagram-post.html"));
  const caption = captionFromMeta(meta, "instagram");
  assert.ok(caption.startsWith("15-minute garlic noodles!"), caption);
  assert.equal(looksLikeRecipeText(caption), true);
  assert.equal(meta["og:image"], "https://scontent.cdninstagram.example/reel.jpg");
});

test("works out the platform and creator handle from social links", () => {
  const tiktok = new URL("https://www.tiktok.com/@pastaqueen/video/7312345");
  assert.equal(detectPlatform(tiktok), "tiktok");
  assert.equal(handleFromUrl(tiktok, "tiktok"), "pastaqueen");
  assert.equal(detectPlatform(new URL("https://youtu.be/abc123")), "youtube");
  assert.equal(handleFromUrl(new URL("https://www.instagram.com/priyacooks/reel/xyz/"), "instagram"), "priyacooks");
  assert.equal(handleFromUrl(new URL("https://www.instagram.com/reel/xyz/"), "instagram"), undefined);
  assert.equal(detectPlatform(new URL("https://sunnykitchen.example/soup")), "web");
});

test("converts ISO durations to minutes", () => {
  assert.equal(isoDurationMinutes("PT1H15M"), 75);
  assert.equal(isoDurationMinutes("PT45M"), 45);
  assert.equal(isoDurationMinutes("nonsense"), undefined);
});

test("blocks private and internal network addresses", () => {
  for (const address of ["127.0.0.1", "10.2.3.4", "172.20.1.1", "192.168.1.10", "169.254.169.254", "100.64.0.1", "0.0.0.0", "::1", "fd00::1", "fe80::1", "::ffff:127.0.0.1", "::ffff:7f00:1"]) {
    assert.equal(isBlockedAddress(address), true, address);
  }
  for (const address of ["8.8.8.8", "142.250.72.14", "2606:4700:4700::1111"]) {
    assert.equal(isBlockedAddress(address), false, address);
  }
});

test("refuses links to private hosts, other schemes and odd ports before fetching", () => {
  for (const link of ["http://localhost/recipe", "http://127.0.0.1/x", "http://[::1]/x", "http://169.254.169.254/latest/meta-data", "file:///etc/passwd", "ftp://example.com/a", "http://printer.local/", "https://example.com:8443/x", "http://user:pw@example.com/"]) {
    assert.throws(() => parsePublicUrl(link), LinkError, link);
  }
  assert.equal(parsePublicUrl("sunnykitchen.example/soup").toString(), "https://sunnykitchen.example/soup");
});

test("a public-looking hostname that resolves to a private address is refused", () => {
  assert.equal(resolvedAddressesArePublic([{ address: "93.184.216.34" }]), true);
  assert.equal(resolvedAddressesArePublic([{ address: "93.184.216.34" }, { address: "10.0.0.5" }]), false);
  assert.equal(resolvedAddressesArePublic([{ address: "::ffff:192.168.0.2" }]), false);
  assert.equal(resolvedAddressesArePublic([]), false);
});
