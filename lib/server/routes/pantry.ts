import "server-only";
import { route } from "@/lib/server/http";
import { generateContent, GEMINI_BUSY_MESSAGE, PHOTO_READ, PHOTO_THINKING, RECEIPT_THINKING, GEMINI_TEXT_MODEL, GEMINI_VISION_MODEL, geminiBusy } from "@/lib/server/gemini";
import {
  ScanPantryPhotoBody,
  ScanPantryPhotoResponse,
  RemixPlannedMealBody,
  RemixPlannedMealResponse,
  ExtractRecipePhotoBody,
  ExtractRecipePhotoResponse,
  ScanReceiptPhotoBody,
  ScanReceiptPhotoResponse,
  SuggestMealsBody,
  SuggestMealsResponse,
} from "@/lib/api/zod";

const rateWindows = new Map<string, { count: number; resetAt: number }>();

function allowAiRequest(key: string): boolean {
  const now = Date.now();
  if (rateWindows.size > 5_000) {
    for (const [address, window] of rateWindows) {
      if (window.resetAt <= now) rateWindows.delete(address);
    }
    if (rateWindows.size > 5_000 && !rateWindows.has(key)) return false;
  }
  const window = rateWindows.get(key);
  if (!window || window.resetAt <= now) {
    rateWindows.set(key, { count: 1, resetAt: now + 10 * 60 * 1000 });
    return true;
  }
  if (window.count >= 12) return false;
  window.count += 1;
  return true;
}

function extractJson(text: string): unknown {
  const trimmed = text.trim().replace(/^```(?:json)?\s*/i, "").replace(/\s*```$/, "");
  return JSON.parse(trimmed);
}

function normalizeIngredient(value: string): string {
  return value.trim().toLocaleLowerCase().replace(/[^a-z0-9 ]/g, "").replace(/\s+/g, " ");
}

function inferDishFormat(value: string): string | undefined {
  const text = normalizeIngredient(value);
  return [
    "salad", "soup", "sandwich", "toast", "wrap", "taco", "bowl",
    "pasta", "skillet", "stir fry", "curry", "pizza", "smoothie",
    "pancake", "frittata", "casserole", "flatbread", "stew", "fritter",
  ].find((format) => text.includes(format));
}

export const scanPantryPhoto = route(async (req, res): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Please sign in to use AI features." });
    return;
  }
  if (!allowAiRequest(req.user.id)) {
    res.status(429).json({ error: "Too many scans. Please try again in a few minutes." });
    return;
  }

  const parsed = ScanPantryPhotoBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (parsed.data.imageData.length > 4_500_000) {
    res.status(413).json({ error: "That photo is too large. Please choose a smaller image." });
    return;
  }

  try {
    const response = await generateContent({
      model: GEMINI_VISION_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `${parsed.data.scene === "shelves"
                ? "Look at this photo of an open fridge, freezer, cupboard or pantry shelf. Identify the distinct food and drink items you can clearly see or read on labels, including ones partly hidden behind others when you're confident. Count each kind once, with a cautious quantity (for example \"about 6\" eggs or \"1 jar\"). Skip containers you can't identify."
                : "Look at this photo of groceries laid out together. Identify distinct, clearly visible food and grocery items."} Return only a JSON array, with up to 30 objects of this exact shape: {"name":"Bananas","emoji":"🍌","category":"Produce","quantity":"1 bunch","confidence":0.94}. Use a short common name, one food emoji for the recognition result, a simple category, a cautious quantity estimate, and confidence from 0 to 1. Do not invent items that are not visibly present. If the image contains no recognizable groceries, return [].`,
            },
            {
              inlineData: {
                data: parsed.data.imageData,
                mimeType: parsed.data.mimeType,
              },
            },
          ],
        },
      ],
      config: { responseMimeType: "application/json", ...PHOTO_THINKING },
    }, PHOTO_READ);

    const items = ScanPantryPhotoResponse.parse(extractJson(response.text ?? "[]"));
    res.json(items.slice(0, 30));
  } catch (error) {
    req.log.error({ err: error }, "Pantry photo scan failed");
    if (geminiBusy(error)) { res.status(503).json({ error: GEMINI_BUSY_MESSAGE }); return; }
    res.status(502).json({ error: "We couldn't read that photo. Try a brighter, closer picture." });
  }
});

export const suggestMeals = route(async (req, res): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Please sign in to use AI features." });
    return;
  }
  if (!allowAiRequest(req.user.id)) {
    res.status(429).json({ error: "Too many requests. Please try again in a few minutes." });
    return;
  }

  const parsed = SuggestMealsBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  if (
    parsed.data.pantryItems.length > 80 ||
    parsed.data.pantryItems.some((item) => item.length > 100) ||
    (parsed.data.dietaryNotes?.length ?? 0) > 240
  ) {
    res.status(400).json({ error: "Please keep the pantry list and notes a little shorter." });
    return;
  }

  try {
    const response = await generateContent({
      model: GEMINI_TEXT_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Suggest 4 realistic, friendly meals that use as many of these groceries as practical: ${parsed.data.pantryItems.join(", ")}.${parsed.data.dietaryNotes ? ` Dietary notes: ${parsed.data.dietaryNotes}.` : ""} Return only a JSON array of objects with this exact shape: {"name":"Cozy tomato soup","category":"soup","summary":"A short appetizing description.","ingredients":["tomatoes","onion"],"prepMinutes":25}. Categories must be breakfast, entree, soup, side, or snack. Keep suggestions simple and use common pantry staples only when needed.`,
            },
          ],
        },
      ],
      config: { responseMimeType: "application/json" },
    });

    const meals = SuggestMealsResponse.parse(extractJson(response.text ?? "[]"));
    res.json(meals.slice(0, 4));
  } catch (error) {
    req.log.error({ err: error }, "Meal suggestions failed");
    if (geminiBusy(error)) { res.status(503).json({ error: GEMINI_BUSY_MESSAGE }); return; }
    res.status(502).json({ error: "Meal ideas are taking a little break. Please try again." });
  }
});

export const remixPlannedMeal = route(async (req, res): Promise<void> => {
  if (!req.user) {
    res.status(401).json({ error: "Please sign in to use AI features." });
    return;
  }
  if (!allowAiRequest(req.user.id)) {
    res.status(429).json({ error: "Too many requests. Please try again in a few minutes." });
    return;
  }

  const parsed = RemixPlannedMealBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }
  const {
    plannedMealName,
    plannedMealCategory,
    plannedIngredients,
    pantryItems,
    previousSuggestions,
  } = parsed.data;
  if (
    plannedMealName.length > 120 ||
    plannedIngredients.length > 40 ||
    pantryItems.length > 80 ||
    [...plannedIngredients, ...pantryItems, ...previousSuggestions].some((item) => item.length > 100)
  ) {
    res.status(400).json({ error: "Please keep the meal and ingredient list a little shorter." });
    return;
  }

  try {
    const response = await generateContent({
      model: GEMINI_TEXT_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `The planned meal is "${plannedMealName}" (${plannedMealCategory}). The ingredients in that meal are: ${plannedIngredients.join(", ") || "none listed"}. Other groceries already logged in the pantry: ${pantryItems.join(", ") || "none listed"}. Do not suggest any of these previous remixes again: ${previousSuggestions.join("; ") || "none"}.\n\nCreate ONE genuinely different dish using the same logged groceries. Reuse the meal's key ingredients and use pantry items where helpful; do not require a new grocery purchase. Make a meaningful change in the dish's form and eating experience, not just a new seasoning, dressing, or garnish. For example, if the planned meal is a salad, suggest a warm Mediterranean-style grain bowl, wrap, soup, or skillet instead of another salad. Choose a different dish format from the planned meal and from all previous remixes. Return only one JSON object with this exact shape: {"name":"Mediterranean chickpea bowl","category":"entree","summary":"A concise appetizing description.","ingredients":["chickpeas","tomatoes","spinach","lemon"],"prepMinutes":25,"dishFormat":"warm grain bowl","whyDifferent":"Turns the salad ingredients into a warm, filling bowl instead of another cold salad."}. Keep the ingredient list grounded in the supplied groceries; basic pantry staples like oil, salt, and pepper are okay.`,
            },
          ],
        },
      ],
      config: { responseMimeType: "application/json" },
    });

    const suggestion = RemixPlannedMealResponse.parse(extractJson(response.text ?? "{}"));
    const normalizedName = suggestion.name.trim().toLocaleLowerCase();
    const normalizedFormat = suggestion.dishFormat.trim().toLocaleLowerCase();
    const repeatsMeal = normalizedName === plannedMealName.trim().toLocaleLowerCase();
    const originalFormat = inferDishFormat(plannedMealName);
    const repeatsFormat = !!originalFormat &&
      `${normalizedName} ${normalizedFormat}`.includes(originalFormat);
    const repeatsSuggestion = previousSuggestions.some((previous) => {
      const normalized = previous.trim().toLocaleLowerCase();
      const formatPrefix = "dish format:";
      const previousFormat = normalized.startsWith(formatPrefix)
        ? normalized.slice(formatPrefix.length).trim()
        : normalized.match(/\(([^)]+)\)$/)?.[1];
      return normalized === normalizedName || previousFormat === normalizedFormat;
    });
    const loggedIngredients = [...plannedIngredients, ...pantryItems].map(normalizeIngredient);
    const pantryStaples = new Set(["salt", "pepper", "black pepper", "oil", "olive oil", "water", "garlic", "onion", "spices", "dried herbs", "vinegar"]);
    const ingredientIsLogged = (ingredient: string) => {
      const normalized = normalizeIngredient(ingredient);
      return loggedIngredients.some((logged) => logged.includes(normalized) || normalized.includes(logged));
    };
    const reusedLoggedIngredients = suggestion.ingredients.filter(ingredientIsLogged).length;
    const unknownIngredients = suggestion.ingredients.filter((ingredient) => {
      const normalized = normalizeIngredient(ingredient);
      return !ingredientIsLogged(ingredient) && !pantryStaples.has(normalized);
    });
    if (
      repeatsMeal ||
      repeatsFormat ||
      repeatsSuggestion ||
      reusedLoggedIngredients < Math.min(2, Math.max(1, plannedIngredients.length)) ||
      unknownIngredients.length > 0
    ) {
      req.log.warn({ plannedMealName, suggestionName: suggestion.name }, "Meal remix did not meet variety or ingredient constraints");
      res.status(502).json({ error: "That idea wasn't different enough or used ingredients you haven't logged. Please try another remix." });
      return;
    }
    res.json(suggestion);
  } catch (error) {
    req.log.error({ err: error }, "Planned meal remix failed");
    if (geminiBusy(error)) { res.status(503).json({ error: GEMINI_BUSY_MESSAGE }); return; }
    res.status(502).json({ error: "We couldn't find a different dish right now. Please try again." });
  }
});

export const extractRecipePhoto = route(async (req, res): Promise<void> => {
  const rawImageData = (req.body as { imageData?: unknown } | undefined)?.imageData;
  const imageData = typeof rawImageData === "string" ? rawImageData : "";
  if (imageData.length > 4_500_000) {
    res.status(413).json({ error: "That recipe photo is too large. Please choose a smaller image." });
    return;
  }
  if (!req.user) {
    res.status(401).json({ error: "Please sign in to use AI features." });
    return;
  }
  if (!allowAiRequest(req.user.id)) {
    res.status(429).json({ error: "Too many recipe imports. Please try again in a few minutes." });
    return;
  }

  const parsed = ExtractRecipePhotoBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  try {
    const response = await generateContent({
      model: GEMINI_VISION_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Read the recipe in this photo. Extract the title, best-fit category, short description, ingredients, numbered cooking instructions, and prep time in minutes when clearly shown. Categories must be exactly breakfast, entree, soup, side, or snack. Preserve ingredient quantities when readable. Do not invent missing recipe details. Return only one JSON object with this exact shape: {"title":"Lemony chickpea soup","category":"soup","description":"A brief summary of the dish.","ingredients":["1 can chickpeas","1 lemon"],"instructions":["Warm the chickpeas in a pot.","Finish with lemon."],"prepMinutes":25,"missingFields":[]}. If ingredients, instructions, or prep time are unreadable or absent, return an empty array or omit prepMinutes and include the corresponding field name in missingFields. If there is no clearly readable recipe title, return {"title":"","category":"entree","description":"","ingredients":[],"instructions":[],"missingFields":["ingredients","instructions","prepMinutes"]}.`,
            },
            {
              inlineData: {
                data: parsed.data.imageData,
                mimeType: parsed.data.mimeType,
              },
            },
          ],
        },
      ],
      config: { responseMimeType: "application/json", ...PHOTO_THINKING },
    }, PHOTO_READ);

    const raw = extractJson(response.text ?? "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      res.status(422).json({ error: "We couldn't find a readable recipe in that photo. Try a clearer picture of the recipe page." });
      return;
    }

    const candidate = raw as Record<string, unknown>;
    const title = typeof candidate.title === "string" ? candidate.title.trim() : "";
    if (!title) {
      res.status(422).json({ error: "We couldn't read the recipe title. Try a brighter, closer photo of the recipe." });
      return;
    }

    const categories = new Set(["breakfast", "entree", "soup", "side", "snack"]);
    const candidateCategory = typeof candidate.category === "string" ? candidate.category.trim().toLowerCase() : "";
    const category = categories.has(candidateCategory) ? candidateCategory : "entree";
    const readStringList = (value: unknown, maxLength: number) =>
      Array.isArray(value)
        ? value.filter((item): item is string => typeof item === "string")
          .map((item) => item.trim().slice(0, maxLength))
          .filter(Boolean)
          .slice(0, 80)
        : [];
    const ingredients = readStringList(candidate.ingredients, 200);
    const instructions = readStringList(candidate.instructions ?? candidate.steps, 1_000);
    const rawPrepMinutes = candidate.prepMinutes;
    const prepMinutes = typeof rawPrepMinutes === "number" && Number.isInteger(rawPrepMinutes) &&
      rawPrepMinutes >= 1 && rawPrepMinutes <= 600
      ? rawPrepMinutes
      : undefined;
    const suppliedMissingFields = Array.isArray(candidate.missingFields)
      ? candidate.missingFields.filter((field): field is string => typeof field === "string")
      : [];
    const missingFields = [
      ...new Set([
        ...suppliedMissingFields.filter((field) => ["ingredients", "instructions", "prepMinutes"].includes(field)),
        ...(ingredients.length ? [] : ["ingredients"]),
        ...(instructions.length ? [] : ["instructions"]),
        ...(prepMinutes ? [] : ["prepMinutes"]),
      ]),
    ];
    const extraction = ExtractRecipePhotoResponse.parse({
      title: title.slice(0, 120),
      category,
      description: typeof candidate.description === "string" ? candidate.description.trim().slice(0, 500) : "",
      ingredients,
      instructions,
      ...(prepMinutes ? { prepMinutes } : {}),
      missingFields,
    });
    res.json(extraction);
  } catch (error) {
    req.log.error({ err: error }, "Recipe photo extraction failed");
    if (geminiBusy(error)) { res.status(503).json({ error: GEMINI_BUSY_MESSAGE }); return; }
    res.status(502).json({ error: "We couldn't read that recipe just now. Try a brighter photo or enter it by hand." });
  }
});

export const scanReceiptPhoto = route(async (req, res): Promise<void> => {
  const rawImageData = (req.body as { imageData?: unknown } | undefined)?.imageData;
  const imageData = typeof rawImageData === "string" ? rawImageData : "";
  if (imageData.length > 4_500_000) {
    res.status(413).json({ error: "That receipt photo is too large. Please choose a smaller image." });
    return;
  }
  if (!req.user) {
    res.status(401).json({ error: "Please sign in to use AI features." });
    return;
  }
  if (!allowAiRequest(req.user.id)) {
    res.status(429).json({ error: "Too many receipt scans. Please try again in a few minutes." });
    return;
  }

  const parsed = ScanReceiptPhotoBody.safeParse(req.body);
  if (!parsed.success) {
    res.status(400).json({ error: parsed.error.message });
    return;
  }

  try {
    const response = await generateContent({
      model: GEMINI_VISION_MODEL,
      contents: [
        {
          role: "user",
          parts: [
            {
              text: `Read this grocery receipt and return only one JSON object with this exact shape: {"store":"Trader Joe's","purchaseDate":"2026-12-14","subtotal":39.80,"total":42.37,"items":[{"name":"Baby spinach","receiptText":"BABY SPINACH","itemNumber":"288-08-0213","quantity":1,"unitPrice":2.99,"lineTotal":2.99,"isFood":true},{"name":"Organic bananas","receiptText":"ORG BNNA","itemNumber":null,"quantity":2.1,"unitPrice":0.29,"lineTotal":0.61,"isFood":true},{"name":"Paper towels","receiptText":"UP&UP PPR TWL","itemNumber":"012-34-5678","quantity":1,"unitPrice":5.49,"lineTotal":5.49,"isFood":false}]}. Use an ISO calendar date (YYYY-MM-DD). Use a numeric total that includes tax only when the receipt's final total is clearly labeled, and do not add up line items when no final total is visible. List each purchased product line once with a plain, readable product name (expand abbreviations like "ORG BNNA" to "Organic bananas" when obvious). The name must say what the product is, the way a person would write it on a shopping list: a brand or line name alone is not a name, so "THRESHOLD PILLOW" becomes "Threshold throw pillow", "ELF LIP OIL" becomes "e.l.f. lip oil", "AG CARD" or "AMERICAN GREETINGS" becomes "Greeting card", and "GG 2% MLK GAL" becomes "2% milk, gallon". When a line shows only a brand, use the store, price and neighbouring lines to name the kind of product; keep the brand in front only when it helps, the line's product text exactly as printed in receiptText, the item number printed on that line in itemNumber (for example Target's DPCI like 288-08-0004, or a UPC/SKU; null when the line has none), quantity (count or weight), unit price, line total after any line discount, and isFood: true for food and drink, false for anything else (cleaning supplies, toiletries, makeup, medicine, paper goods, pet supplies, clothing, home goods). Leave out tax, bag fees, deposits, coupons as separate lines, subtotal/total rows, and payment lines. Use null for any field that is absent or unreadable. Ignore payment card numbers, loyalty IDs, cashier names, addresses, phone numbers, and all other personal details. The photo is used for extraction only.`,
            },
            {
              inlineData: {
                data: parsed.data.imageData,
                mimeType: parsed.data.mimeType,
              },
            },
          ],
        },
      ],
      config: { responseMimeType: "application/json", ...RECEIPT_THINKING },
    }, PHOTO_READ);

    const raw = extractJson(response.text ?? "{}");
    if (!raw || typeof raw !== "object" || Array.isArray(raw)) {
      res.status(502).json({ error: "We couldn't read that receipt. Try a clearer photo or enter the total by hand." });
      return;
    }

    const candidate = raw as Record<string, unknown>;
    const store = typeof candidate.store === "string" && candidate.store.trim()
      ? candidate.store.trim().slice(0, 100)
      : null;
    const rawDate = typeof candidate.purchaseDate === "string" ? candidate.purchaseDate.trim() : "";
    const parsedDate = /^\d{4}-\d{2}-\d{2}$/.test(rawDate) ? new Date(`${rawDate}T12:00:00Z`) : null;
    const purchaseDate = parsedDate && Number.isFinite(parsedDate.getTime()) &&
      parsedDate.toISOString().slice(0, 10) === rawDate
      ? rawDate
      : null;
    const rawTotal = candidate.total;
    const totalCandidate = typeof rawTotal === "number"
      ? rawTotal
      : typeof rawTotal === "string"
        ? Number(rawTotal.replace(/[^0-9.]/g, ""))
        : Number.NaN;
    const total = Number.isFinite(totalCandidate) && totalCandidate >= 0
      ? Math.round(totalCandidate * 100) / 100
      : null;
    const suppliedMissingFields = Array.isArray(candidate.missingFields)
      ? candidate.missingFields.filter((field): field is string => typeof field === "string")
      : [];
    const missingFields = [...new Set([
      ...suppliedMissingFields.filter((field) => ["store", "purchaseDate", "total"].includes(field)),
      ...(store ? [] : ["store"]),
      ...(purchaseDate ? [] : ["purchaseDate"]),
      ...(total !== null ? [] : ["total"]),
    ])];

    const money = (value: unknown): number | null => {
      const n = typeof value === "number"
        ? value
        : typeof value === "string" ? Number(value.replace(/[^0-9.]/g, "")) : Number.NaN;
      return Number.isFinite(n) && n >= 0 && n < 100_000 ? Math.round(n * 100) / 100 : null;
    };
    const subtotal = money(candidate.subtotal);
    const items = (Array.isArray(candidate.items) ? candidate.items : [])
      .flatMap((entry) => {
        if (!entry || typeof entry !== "object" || Array.isArray(entry)) return [];
        const line = entry as Record<string, unknown>;
        const name = typeof line.name === "string" ? line.name.replace(/\s+/g, " ").trim().slice(0, 120) : "";
        const unitPrice = money(line.unitPrice);
        const rawQuantity = typeof line.quantity === "number" ? line.quantity : Number(line.quantity);
        const quantity = Number.isFinite(rawQuantity) && rawQuantity > 0 && rawQuantity < 1000
          ? Math.round(rawQuantity * 1000) / 1000
          : 1;
        const lineTotal = money(line.lineTotal) ?? (unitPrice !== null ? Math.round(unitPrice * quantity * 100) / 100 : null);
        if (!name || lineTotal === null) return [];
        const receiptText = typeof line.receiptText === "string" ? line.receiptText.replace(/\s+/g, " ").trim().slice(0, 120) : "";
        const itemNumber = typeof line.itemNumber === "string" || typeof line.itemNumber === "number"
          ? String(line.itemNumber).replace(/[^0-9A-Za-z-]/g, "").slice(0, 24)
          : "";
        return [{
          name, quantity, unitPrice, lineTotal,
          ...(typeof line.isFood === "boolean" ? { isFood: line.isFood } : {}),
          ...(receiptText ? { receiptText } : {}),
          ...(/\d{4}/.test(itemNumber.replace(/-/g, "")) ? { itemNumber } : {}),
        }];
      })
      .slice(0, 80);

    const result = ScanReceiptPhotoResponse.parse({ store, purchaseDate, total, subtotal, items, missingFields });
    res.json({ ...result, purchaseDate });
  } catch (error) {
    req.log.error({ err: error }, "Receipt photo scan failed");
    if (geminiBusy(error)) { res.status(503).json({ error: GEMINI_BUSY_MESSAGE }); return; }
    res.status(502).json({ error: "We couldn't read that receipt just now. Try a clearer photo or enter the total by hand." });
  }
});

