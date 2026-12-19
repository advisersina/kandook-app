import { describe, expect, it, vi } from 'vitest';
import { Svix } from 'svix';
import type { KeyWebhookEvent } from '../src/lib/webhookEvents.ts';
import { sendKeyWebhook } from './webhooks.ts';

const event: KeyWebhookEvent = {
  id: 'campaign_completed_cmp_1_2026-12-18T10_00_00_000Z',
  type: 'campaign.completed',
  createdAt: '2026-12-18T10:00:00.000Z',
  data: { campaignId: 'cmp_1', status: 'completed' },
};

function jsonResponse(body: unknown, status = 200): Response {
  return new Response(JSON.stringify(body), {
    status,
    headers: { 'content-type': 'application/json' },
  });
}

describe('sendKeyWebhook', () => {
  it('creates the Svix app and sends the key event as a message', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ id: 'app_123', name: 'MAKDAN', uid: 'kandook', metadata: {} }),
      )
      .mockResolvedValueOnce(jsonResponse({ id: 'msg_123', eventType: event.type, payload: event }));
    const svix = new Svix('fake-token', { fetch: fetchMock });

    const result = await sendKeyWebhook(event, { svix });

    expect(result).toEqual({ appId: 'app_123', messageId: 'msg_123', duplicate: false });
    expect(fetchMock).toHaveBeenCalledTimes(2);

    const [appUrl, appInit] = fetchMock.mock.calls[0];
    expect(String(appUrl)).toBe('https://api.svix.com/api/v1/app?get_if_exists=true');
    expect(appInit?.method).toBe('POST');
    expect(JSON.parse(String(appInit?.body))).toMatchObject({ name: 'MAKDAN', uid: 'kandook' });

    const [messageUrl, messageInit] = fetchMock.mock.calls[1];
    expect(String(messageUrl)).toBe('https://api.svix.com/api/v1/app/app_123/msg?with_content=false');
    expect(messageInit?.method).toBe('POST');
    expect(JSON.parse(String(messageInit?.body))).toMatchObject({
      eventType: event.type,
      eventId: event.id,
      payload: event,
    });
    expect((messageInit?.headers as Record<string, string>)['idempotency-key']).toBe(event.id);
  });

  it('treats a repeated event id as already accepted', async () => {
    const fetchMock = vi
      .fn<typeof fetch>()
      .mockResolvedValueOnce(
        jsonResponse({ id: 'app_123', name: 'MAKDAN', uid: 'kandook', metadata: {} }),
      )
      .mockResolvedValueOnce(jsonResponse({ code: 'conflict', detail: 'Event already exists' }, 409));
    const svix = new Svix('fake-token', { fetch: fetchMock });

    const result = await sendKeyWebhook(event, { svix });

    expect(result).toEqual({ appId: 'app_123', messageId: null, duplicate: true });
  });

  it('rejects invalid event ids before calling Svix', async () => {
    const fetchMock = vi.fn<typeof fetch>();
    const svix = new Svix('fake-token', { fetch: fetchMock });

    await expect(sendKeyWebhook({ ...event, id: 'bad.id' }, { svix })).rejects.toThrow(
      'Invalid webhook event.',
    );
    expect(fetchMock).not.toHaveBeenCalled();
  });
});
