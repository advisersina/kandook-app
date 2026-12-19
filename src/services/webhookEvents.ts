import type { KeyWebhookEvent } from '../lib/webhookEvents';

const relayUrl = (import.meta.env.VITE_WEBHOOK_RELAY_URL ?? '').trim().replace(/\/+$/, '');

/**
 * Posts a key event to the server-side relay. The relay owns SVIX_API_KEY and
 * talks to Svix; the browser bundle never contains the key.
 */
export function emitKeyWebhookEvent(event: KeyWebhookEvent): void {
  if (!relayUrl) return;
  void fetch(`${relayUrl}/api/webhooks/events`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(event),
    keepalive: true,
  }).catch(() => undefined);
}
