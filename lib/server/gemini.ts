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
