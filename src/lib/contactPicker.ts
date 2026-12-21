import { digitsEn } from './format';
import type { Contact } from './types';

export const CONTACT_PICKER_LIMIT = 20;
export const CONTACT_PICKER_SUGGESTED = 5;

export interface ContactPickerResult {
  items: Contact[];
  totalMatches: number;
}

export function contactDisplayName(contact: Contact): string {
  return `${contact.firstName ?? ''} ${contact.lastName ?? ''}`.trim() || contact.phone || 'بدون نام';
}

function phoneDigits(value: string): string {
  return digitsEn(String(value ?? '')).replace(/\D/g, '');
}

/**
 * With an empty query only a few suggested contacts are returned.
 * With a query, all contacts are searched and only the first `limit` matches are returned.
 */
export function searchContactsForPicker(
  contacts: Contact[],
  query: string,
  limit: number = CONTACT_PICKER_LIMIT,
): ContactPickerResult {
  const max = Math.max(1, Math.trunc(limit) || CONTACT_PICKER_LIMIT);
  const q = query.trim().toLowerCase();
  if (!q) {
    return {
      items: contacts.slice(0, Math.min(max, CONTACT_PICKER_SUGGESTED)),
      totalMatches: contacts.length,
    };
  }
  const qDigits = phoneDigits(q);
  const qEn = digitsEn(q);
  const items: Contact[] = [];
  let totalMatches = 0;
  for (const contact of contacts) {
    const name = `${contact.firstName ?? ''} ${contact.lastName ?? ''}`.toLowerCase();
    const text = `${name} ${contact.city ?? ''} ${contact.business ?? ''} ${contact.phone ?? ''}`.toLowerCase();
    const matchesText = text.includes(q) || text.includes(qEn);
    const matchesPhone = qDigits.length >= 2 && phoneDigits(contact.phone ?? '').includes(qDigits);
    if (!matchesText && !matchesPhone) continue;
    totalMatches += 1;
    if (items.length < max) items.push(contact);
  }
  return { items, totalMatches };
}
