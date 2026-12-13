/**
 * Public client env for Vite (VITE_*) with Next-era NEXT_PUBLIC_* fallback.
 * Prefer VITE_*; fail closed in production when a required key is missing.
 */

function readPublic(name: string): string | undefined {
  const vite = process.env[`VITE_${name}`];
  const legacy = process.env[`NEXT_PUBLIC_${name}`];
  if (typeof vite === "string" && vite.length > 0) return vite;
  if (typeof legacy === "string" && legacy.length > 0) return legacy;
  return undefined;
}

function isProduction(): boolean {
  return process.env.NODE_ENV === "production";
}

/** Queue upload endpoint. Required in production. */
export function getUploadEndpoint(): string {
  const fromEnv = readPublic("UPLOAD_ENDPOINT");
  if (fromEnv) return fromEnv;
  if (isProduction())
    throw new Error("VITE_UPLOAD_ENDPOINT is required in production");
  return "http://localhost:4200/upload";
}

/** Full WebSocket URL, or host/port pieces. Required in production. */
export function getWebSocketUrlFromEnv(): string {
  const full = readPublic("WEBSOCKET_URL");
  if (full) return full;

  const host = readPublic("WEBSOCKET_HOST");
  const port = readPublic("WEBSOCKET_PORT");
  if (host && port) {
    const protocol = isProduction() ? "wss" : "ws";
    return `${protocol}://${host}:${port}`;
  }

  if (isProduction())
    throw new Error(
      "VITE_WEBSOCKET_URL (or VITE_WEBSOCKET_HOST + VITE_WEBSOCKET_PORT) is required in production"
    );

  return "ws://localhost:8080";
}
