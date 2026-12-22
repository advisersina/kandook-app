import type { DeviceSms } from '../services/smsGateway';
import type { Conversation } from './types';
import { normalizeSenderAddress, senderKey } from './inboxClassifier';

/**
 * Cleans device inbox rows before they go to the existing incoming-message import.
 * Keeps the original sender text (brand names are preserved) and removes empty
 * or repeated rows. Identical rows in one batch are collapsed.
 */
export function mapDeviceInboxMessages(messages: DeviceSms[]): DeviceSms[] {
  const seen = new Set<string>();
  const out: DeviceSms[] = [];
  for (const row of Array.isArray(messages) ? messages : []) {
    const senderRaw = String(row?.phoneNumber ?? '').replace(/\s+/g, ' ').trim();
    const body = String(row?.body ?? '').trim();
    const sender = normalizeSenderAddress(senderRaw);
    if (!sender || !body) continue;
    const rawDate = Number(row?.date);
    const date = Number.isFinite(rawDate) && rawDate > 0 ? rawDate : Date.now();
    const key = `${senderKey(sender.phone)}|${date}|${body}`;
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({ phoneNumber: sender.displayName ?? sender.phone, body, date });
  }
  return out;
}

/** Removes messages that already exist in a conversation (same sender, time, and body). */
export function filterNewInboxMessages(messages: DeviceSms[], conversations: Conversation[]): DeviceSms[] {
  const existing = new Set<string>();
  conversations.forEach((conv) => {
    const key = senderKey(conv.phone);
    conv.messages.forEach((msg) => {
      if (msg.direction === 'in') existing.add(`${key}|${msg.at}|${msg.body}`);
    });
  });
  return messages.filter((row) => {
    const sender = normalizeSenderAddress(row.phoneNumber);
    if (!sender) return false;
    const at = new Date(row.date || Date.now()).toISOString();
    return !existing.has(`${senderKey(sender.phone)}|${at}|${row.body}`);
  });
}
