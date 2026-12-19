export const KEY_WEBHOOK_EVENT_TYPES = [
  'campaign.completed',
  'campaign.failed',
  'campaign.cancelled',
  'send-job.delivered',
  'send-job.failed',
  'send-job.unknown',
  'webhook.test',
] as const;

export type KeyWebhookEventType = (typeof KEY_WEBHOOK_EVENT_TYPES)[number];

/** Wire format posted by the app to the server-side Svix relay. */
export interface KeyWebhookEvent {
  id: string;
  type: KeyWebhookEventType;
  createdAt: string;
  data: Record<string, unknown>;
}

/** Svix event IDs must not contain dots; keep them stable and URL-safe. */
const EVENT_ID_PATTERN = /^[A-Za-z0-9_-]+$/;

export function isKeyWebhookEvent(value: unknown): value is KeyWebhookEvent {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const event = value as Partial<KeyWebhookEvent>;
  return (
    typeof event.id === 'string' &&
    EVENT_ID_PATTERN.test(event.id) &&
    typeof event.type === 'string' &&
    (KEY_WEBHOOK_EVENT_TYPES as readonly string[]).includes(event.type) &&
    typeof event.createdAt === 'string' &&
    !Number.isNaN(Date.parse(event.createdAt)) &&
    Boolean(event.data) &&
    typeof event.data === 'object' &&
    !Array.isArray(event.data)
  );
}

export function makeWebhookEventId(type: KeyWebhookEventType, sourceId: string, at: string): string {
  return `${type}_${sourceId}_${at}`.replace(/[^A-Za-z0-9_-]/g, '_');
}
