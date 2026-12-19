import { createServer, type IncomingMessage, type Server, type ServerResponse } from 'node:http';
import { pathToFileURL } from 'node:url';
import { isKeyWebhookEvent } from '../src/lib/webhookEvents.ts';
import { sendKeyWebhook, WebhookConfigError } from './webhooks.ts';

const MAX_BODY_BYTES = 64 * 1024;

function sendJson(
  res: ServerResponse,
  status: number,
  body: unknown,
  corsOrigin?: string,
): void {
  const headers: Record<string, string> = { 'content-type': 'application/json; charset=utf-8' };
  if (corsOrigin) {
    headers['access-control-allow-origin'] = corsOrigin;
    headers.vary = 'Origin';
  }
  res.writeHead(status, headers);
  res.end(JSON.stringify(body));
}

function readJson(req: IncomingMessage): Promise<unknown> {
  return new Promise((resolve, reject) => {
    let size = 0;
    let tooLarge = false;
    const chunks: Buffer[] = [];
    req.on('data', (chunk: Buffer) => {
      size += chunk.length;
      if (size > MAX_BODY_BYTES) {
        tooLarge = true;
        return;
      }
      chunks.push(chunk);
    });
    req.on('end', () => {
      if (tooLarge) {
        reject(new Error('payload_too_large'));
        return;
      }
      try {
        resolve(JSON.parse(Buffer.concat(chunks).toString('utf8')));
      } catch {
        reject(new Error('invalid_json'));
      }
    });
    req.on('error', reject);
  });
}

export function createWebhookRelay(options: { allowedOrigin?: string } = {}): Server {
  const allowedOrigin =
    options.allowedOrigin ?? process.env.WEBHOOK_ALLOWED_ORIGIN ?? 'http://localhost:3000';

  return createServer(async (req, res) => {
    const origin = req.headers.origin;
    const corsOrigin =
      origin && (allowedOrigin === '*' || origin === allowedOrigin) ? origin : undefined;
    const path = new URL(req.url ?? '/', 'http://localhost').pathname;

    if (req.method === 'OPTIONS') {
      const headers: Record<string, string> = {
        'access-control-allow-methods': 'POST, OPTIONS',
        'access-control-allow-headers': 'content-type',
      };
      if (corsOrigin) {
        headers['access-control-allow-origin'] = corsOrigin;
        headers.vary = 'Origin';
      }
      res.writeHead(204, headers);
      res.end();
      return;
    }

    if (req.method === 'GET' && path === '/health') {
      sendJson(res, 200, { ok: true, service: 'webhooks' }, corsOrigin);
      return;
    }

    if (path !== '/api/webhooks/events') {
      sendJson(res, 404, { ok: false, error: 'not_found' }, corsOrigin);
      return;
    }

    if (req.method !== 'POST') {
      sendJson(res, 405, { ok: false, error: 'method_not_allowed' }, corsOrigin);
      return;
    }

    if (origin && !corsOrigin && allowedOrigin !== '*') {
      sendJson(res, 403, { ok: false, error: 'origin_not_allowed' });
      return;
    }

    let event: unknown;
    try {
      event = await readJson(req);
    } catch (error) {
      const message = error instanceof Error ? error.message : 'invalid_body';
      const status = message === 'payload_too_large' ? 413 : 400;
      sendJson(res, status, { ok: false, error: message }, corsOrigin);
      return;
    }

    if (!isKeyWebhookEvent(event)) {
      sendJson(res, 422, { ok: false, error: 'invalid_event' }, corsOrigin);
      return;
    }

    try {
      const result = await sendKeyWebhook(event);
      sendJson(res, 202, { ok: true, ...result }, corsOrigin);
    } catch (error) {
      if (error instanceof WebhookConfigError) {
        sendJson(res, 503, { ok: false, error: 'webhook_relay_not_configured' }, corsOrigin);
        return;
      }
      console.error('Svix webhook delivery failed:', error instanceof Error ? error.message : error);
      sendJson(res, 502, { ok: false, error: 'svix_request_failed' }, corsOrigin);
    }
  });
}

const isMain = process.argv[1] ? import.meta.url === pathToFileURL(process.argv[1]).href : false;

if (isMain) {
  const parsedPort = Number(process.env.WEBHOOK_PORT ?? 8787);
  const port = Number.isInteger(parsedPort) && parsedPort > 0 ? parsedPort : 8787;
  const host = process.env.WEBHOOK_HOST ?? '127.0.0.1';
  const server = createWebhookRelay();
  server.listen(port, host, () => {
    console.log(`Webhook relay listening on http://${host}:${port}`);
  });
}
