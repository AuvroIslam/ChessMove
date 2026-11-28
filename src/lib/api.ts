// Where the ChessMove API server lives. Empty (same origin) in development and when one server
// hosts everything; set VITE_API_URL when the site is on Vercel and the API runs elsewhere,
// e.g. VITE_API_URL=https://chessmove-api.onrender.com
const RAW = (import.meta.env.VITE_API_URL as string | undefined)?.trim() ?? "";
export const API_BASE = RAW.replace(/\/+$/, "");

/** Full URL for an API path like "/api/coach". */
export function apiUrl(path: string): string {
  return `${API_BASE}${path}`;
}

/** WebSocket URL of the arena (/ws), on the API server. */
export function arenaWsUrl(): string {
  if (API_BASE) return `${API_BASE.replace(/^http/, "ws")}/ws`;
  return `${location.protocol === "https:" ? "wss" : "ws"}://${location.host}/ws`;
}
