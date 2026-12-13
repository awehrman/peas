/**
 * WebSocket URL configuration utility
 * Provides a centralized way to configure WebSocket URLs across the frontend
 */

import { getWebSocketUrlFromEnv } from "./public-env";

export function getWebSocketUrl(): string {
  return getWebSocketUrlFromEnv();
}

/**
 * Get the WebSocket URL with a queue auth token attached, when one is available.
 * Browsers can't set headers on WebSocket handshakes, so the token goes in the query.
 */
export async function getAuthenticatedWebSocketUrl(
  getQueueToken?: () => Promise<string>
): Promise<string> {
  const url = getWebSocketUrl();

  if (!getQueueToken) {
    return url;
  }

  const authenticatedUrl = new URL(url);
  authenticatedUrl.searchParams.set("token", await getQueueToken());
  return authenticatedUrl.toString();
}

/**
 * WebSocket configuration options
 */
export interface WebSocketConfig {
  /** WebSocket URL */
  wsUrl: string;
  /** Whether to auto-reconnect */
  autoReconnect?: boolean;
  /** Reconnection interval in milliseconds */
  reconnectInterval?: number;
  /** Maximum number of reconnection attempts */
  maxReconnectAttempts?: number;
}

/**
 * Get default WebSocket configuration
 */
export function getDefaultWebSocketConfig(): WebSocketConfig {
  return {
    wsUrl: getWebSocketUrl(),
    autoReconnect: true,
    reconnectInterval: 3000,
    maxReconnectAttempts: 5,
  };
}
