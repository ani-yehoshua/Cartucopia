import "server-only";
import { GoogleGenAI, type GenerateContentParameters, type GenerateContentResponse } from "@google/genai";

let client: GoogleGenAI | null = null;

/** Gemini client using the project's own Google AI Studio key. */
export function gemini(): GoogleGenAI {
    if (!client) {
        const apiKey = process.env.GEMINI_API_KEY;
        if (!apiKey) {
            throw new Error("GEMINI_API_KEY must be set for AI features.");
        }
        client = new GoogleGenAI({ apiKey });
    }
    return client;
}

// The model names Replit's Gemini integration used. Override them with env
// vars if Google names them differently for your key.
export const GEMINI_VISION_MODEL =
    process.env.GEMINI_VISION_MODEL ?? "gemini-3.8-flash";
export const GEMINI_TEXT_MODEL =
    process.env.GEMINI_TEXT_MODEL ?? "gemini-4-hydrogen";

const RETRYABLE = new Set([408, 429, 500, 502, 503, 504]);
const statusOf = (error: unknown) => (error as { status?: unknown } | null)?.status;

/** Raised when Gemini didn't answer within the time this request has left. */
class GeminiTimeout extends Error {
    readonly status = 504;
    constructor() { super("Gemini didn't answer in time"); }
}

/**
 * generateContent that always gives up in time. Vercel stops a function at
 * 60 seconds (a bare 504 for the app), and under heavy demand Gemini can
 * either hang or answer 503 "high demand". Each try gets at most 30 seconds,
 * busy answers are retried after a short pause while time remains, and the
 * whole call ends by `budgetMs` so the route can still send a friendly reply.
 */
export async function generateContent(
    params: GenerateContentParameters,
    { budgetMs = 48_000 }: { budgetMs?: number } = {},
): Promise<GenerateContentResponse> {
    const deadline = Date.now() + budgetMs;
    for (let attempt = 0; ; attempt++) {
        const remaining = deadline - Date.now();
        const timeout = new AbortController();
        const timer = setTimeout(() => timeout.abort(), Math.min(30_000, remaining));
        try {
            return await gemini().models.generateContent({ ...params, config: { ...params.config, abortSignal: timeout.signal } });
        } catch (error) {
            const timedOut = timeout.signal.aborted;
            const pause = 1_000 * (attempt + 1);
            const canRetry = (timedOut || RETRYABLE.has(statusOf(error) as number)) && deadline - Date.now() - pause > 8_000;
            if (!canRetry) throw timedOut ? new GeminiTimeout() : error;
            await new Promise((resolve) => setTimeout(resolve, pause));
        } finally {
            clearTimeout(timer);
        }
    }
}

/** True when Gemini was overloaded, rate-limited or too slow, even after retrying. */
export function geminiBusy(error: unknown): boolean {
    const status = statusOf(error);
    if (status === 429 || status === 503 || status === 504) return true;
    const message = error instanceof Error ? error.message : String(error ?? "");
    return /high demand|UNAVAILABLE|RESOURCE_EXHAUSTED|DEADLINE_EXCEEDED/i.test(message);
}

/** What to tell people when Gemini is busy: it isn't their photo's fault. */
export const GEMINI_BUSY_MESSAGE = "Our photo and recipe reader is extra busy right now. Give it a minute and try again.";
