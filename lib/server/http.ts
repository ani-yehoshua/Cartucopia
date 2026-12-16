import "server-only";
import type { NextRequest } from "next/server";
import type { AuthUser } from "@/lib/api/zod";
import { getAuthUser } from "@/lib/server/auth";

/**
 * A small request/response pair for the API handlers in lib/server/routes.
 * The handlers were written for Express; this keeps their logic unchanged
 * while each one is served by a Next.js Route Handler under app/api.
 */
export type ApiRequest = {
    method: string;
    headers: Headers;
    body: unknown;
    query: Record<string, string>;
    params: Record<string, string>;
    user: AuthUser | null;
    log: {
        error: (details: unknown, message?: string) => void;
        warn: (details: unknown, message?: string) => void;
    };
};

export class ApiResponse {
    statusCode = 200;
    headers = new Headers();
    body: BodyInit | null = null;
    get headersSent() {
        return this.body !== null;
    }

    status(code: number) {
        this.statusCode = code;
        return this;
    }

    json(value: unknown) {
        this.headers.set("Content-Type", "application/json; charset=utf-8");
        this.body = JSON.stringify(value);
        return this;
    }

    sendStatus(code: number) {
        this.statusCode = code;
        this.body = "";
        return this;
    }

    setHeader(name: string, value: string) {
        this.headers.set(name, value);
        return this;
    }

    redirect(url: string, code = 302) {
        this.statusCode = code;
        this.headers.set("Location", url);
        this.body = "";
        return this;
    }

    toResponse(): Response {
        const noBody = [204, 205, 304].includes(this.statusCode);
        return new Response(noBody ? null : this.body, {
            status: this.statusCode,
            headers: this.headers,
        });
    }
}

type Handler = (req: ApiRequest, res: ApiResponse) => Promise<void>;
type RouteContext = { params: Promise<Record<string, string | string[]>> };

const BODY_METHODS = new Set(["POST", "PUT", "PATCH", "DELETE"]);

function logger(method: string, path: string) {
    return {
        error: (details: unknown, message?: string) =>
            console.error(`[${method} ${path}] ${message ?? "error"}`, details),
        warn: (details: unknown, message?: string) =>
            console.warn(`[${method} ${path}] ${message ?? "warning"}`, details),
    };
}

export function route(handler: Handler) {
    return async (request: NextRequest, context: RouteContext) => {
        const res = new ApiResponse();
        const path = request.nextUrl.pathname;
        const log = logger(request.method, path);

        let body: unknown = undefined;
        if (BODY_METHODS.has(request.method)) {
            const text = await request.text();
            if (text) {
                try {
                    body = JSON.parse(text);
                } catch {
                    return Response.json(
                        { error: "The request body isn't valid JSON." },
                        { status: 400 },
                    );
                }
            }
        }

        const rawParams = (await context?.params) ?? {};
        const params = Object.fromEntries(
            Object.entries(rawParams).map(([key, value]) => [
                key,
                Array.isArray(value) ? value.join("/") : value,
            ]),
        );

        try {
            const req: ApiRequest = {
                method: request.method,
                headers: request.headers,
                body,
                query: Object.fromEntries(request.nextUrl.searchParams),
                params,
                user: await getAuthUser(),
                log,
            };
            await handler(req, res);
        } catch (error) {
            log.error(error, "Unhandled API error");
            return Response.json(
                { error: "Something went wrong. Please try again." },
                { status: 500 },
            );
        }

        return res.toResponse();
    };
}
