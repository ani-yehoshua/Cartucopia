import "server-only";
import type { ApiRequest } from "@/lib/server/http";

/** The website address invite links point at: CARTUCOPIA_SITE_URL, else the address this request came in on. */
export function siteOrigin(req: ApiRequest): string {
  const configured = process.env.CARTUCOPIA_SITE_URL?.replace(/\/+$/, "");
  if (configured) return configured;
  const host = req.headers.get("x-forwarded-host") ?? req.headers.get("host") ?? "www.cartucopiaapp.com";
  // Dev servers (this computer, or a phone on the same Wi-Fi) answer on plain http.
  const local = /^(localhost|127\.0\.0\.1|10\.\d+\.\d+\.\d+|192\.168\.\d+\.\d+|172\.(1[6-9]|2\d|3[01])\.\d+\.\d+)(:\d+)?$/.test(host);
  return `${local ? "http" : "https"}://${host}`;
}
