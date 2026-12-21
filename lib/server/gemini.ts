import "server-only";
import { GoogleGenAI } from "@google/genai";

let client: GoogleGenAI | null = null;

/** Gemini client using the project's own Google AI Studio key. */
export function gemini(): GoogleGenAI {
    if (!client) {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
            throw new Error("GEMINI_API_KEY must be set for AI features.");
        }
        // Gemini sometimes answers 503 "high demand" or 429 for a moment; the SDK
        // retries those (and 408/500/502/504) with backoff: about 1s, 2s, then 4s.
        client = new GoogleGenAI({ apiKey, httpOptions: { retryOptions: { attempts: 4 } } });
    }
    return client;
}

// The model names Replit's Gemini integration used. Override them with env
// vars if Google names them differently for your key.
export const GEMINI_VISION_MODEL =
    process.env.GEMINI_VISION_MODEL ?? "gemini-3.8-flash";
export const GEMINI_TEXT_MODEL =
    process.env.GEMINI_TEXT_MODEL ?? "gemini-4-hydrogen";

/** True when Gemini was overloaded or rate-limited even after retrying. */
export function geminiBusy(error: unknown): boolean {
    const status = (error as { status?: unknown } | null)?.status;
    if (status === 429 || status === 503) return true;
    const message = error instanceof Error ? error.message : String(error ?? "");
    return /high demand|UNAVAILABLE|RESOURCE_EXHAUSTED|Retryable HTTP Error/i.test(message);
}

/** What to tell people when Gemini is busy: it isn't their photo's fault. */
export const GEMINI_BUSY_MESSAGE = "Our photo and recipe reader is extra busy right now. Give it a minute and try again.";
