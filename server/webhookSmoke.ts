import type { KeyWebhookEvent } from '../src/lib/webhookEvents.ts';
import { sendKeyWebhook } from './webhooks.ts';

const event: KeyWebhookEvent = {
  id: `webhook_test_${Date.now().toString(36)}`,
  type: 'webhook.test',
  createdAt: new Date().toISOString(),
  data: {
    source: 'kandook',
    message: 'Test event from the MAKDAN webhook relay.',
  },
};

try {
  const result = await sendKeyWebhook(event);
  console.log(JSON.stringify({ ok: true, eventType: event.type, eventId: event.id, ...result }));
} catch (error) {
  console.error(
    JSON.stringify({
      ok: false,
      eventType: event.type,
      error: error instanceof Error ? error.message : String(error),
    }),
  );
  process.exitCode = 1;
}
