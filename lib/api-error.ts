/**
 * The sentence to show for a failed API call. The server's own `error` text
 * comes first; ApiError.message starts with "HTTP 502 Bad Gateway: …", which
 * isn't meant for people.
 */
export function friendlyApiError(error: unknown, fallback: string): string {
  const data = (error as { data?: { error?: unknown } } | null)?.data;
  if (typeof data?.error === 'string' && data.error.trim()) return data.error;
  if (error instanceof Error && error.message && !/^HTTP \d{3}/.test(error.message)) return error.message;
  return fallback;
}
