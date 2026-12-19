import { ApiException, Svix } from 'svix';
import { isKeyWebhookEvent, type KeyWebhookEvent } from '../src/lib/webhookEvents.ts';

export const SVIX_APP_NAME = 'MAKDAN';
export const SVIX_APP_UID = 'kandook';

export class WebhookConfigError extends Error {}

export interface WebhookDeliveryResult {
  appId: string;
  messageId: string | null;
  duplicate: boolean;
}

export interface SendWebhookOptions {
  svix?: Svix;
  appUid?: string;
  apiKey?: string;
}

export function createSvixClient(apiKey: string | undefined = process.env.SVIX_API_KEY): Svix {
  const token = apiKey?.trim();
  if (!token) {
    throw new WebhookConfigError('SVIX_API_KEY is not set. Add your Svix API key to the server environment.');
  }
  return new Svix(token);
}

/**
 * Sends one key event through Svix. Svix signs the request with Standard
 * Webhooks, retries failed deliveries, and keeps delivery logs per endpoint.
 */
export async function sendKeyWebhook(
  event: KeyWebhookEvent,
  options: SendWebhookOptions = {},
): Promise<WebhookDeliveryResult> {
  if (!isKeyWebhookEvent(event)) {
    throw new Error('Invalid webhook event.');
  }

  const svix = options.svix ?? createSvixClient(options.apiKey);
  const appUid = options.appUid ?? SVIX_APP_UID;
  const app = await svix.application.getOrCreate({
    name: SVIX_APP_NAME,
    uid: appUid,
  });

  try {
    const message = await svix.message.create(
      app.id,
      {
        eventType: event.type,
        eventId: event.id,
        payload: event,
      },
      { idempotencyKey: event.id },
    );
    return { appId: app.id, messageId: message.id, duplicate: false };
  } catch (error) {
    // Svix returns 409 when the same eventId was already accepted.
    if (error instanceof ApiException && error.code === 409) {
      return { appId: app.id, messageId: null, duplicate: true };
    }
    throw error;
  }
}
