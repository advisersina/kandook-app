import { describe, expect, it } from 'vitest';
import {
  CONTACT_PICKER_LIMIT,
  CONTACT_PICKER_SUGGESTED,
  contactDisplayName,
  searchContactsForPicker,
} from './contactPicker';
import type { Contact } from './types';

function makeContact(i: number, patch: Partial<Contact> = {}): Contact {
  return {
    id: `ct_${i}`,
    firstName: 'مخاطب',
    lastName: `آزمایشی ${i}`,
    phone: `0912${String(1000000 + i)}`,
    city: 'تهران',
    business: 'کسب‌وکار',
    groupId: null,
    createdAt: '2026-12-01T00:00:00.000Z',
    source: 'manual',
    consent: 'granted',
    consentDate: null,
    unsubscribed: false,
    unsubscribedAt: null,
    notes: '',
    ...patch,
  };
}

const tenThousand = Array.from({ length: 10_000 }, (_, i) => makeContact(i));

describe('searchContactsForPicker', () => {
  it('shows only a few suggestions when the query is empty', () => {
    const result = searchContactsForPicker(tenThousand, '');
    expect(result.items).toHaveLength(CONTACT_PICKER_SUGGESTED);
    expect(result.items[0].id).toBe('ct_0');
    expect(result.totalMatches).toBe(10_000);
  });

  it('searches all contacts and finds matches beyond the first page', () => {
    const result = searchContactsForPicker(tenThousand, 'آزمایشی 9999');
    expect(result.items.map((c) => c.id)).toEqual(['ct_9999']);
    expect(result.totalMatches).toBe(1);
  });

  it('limits visible results while reporting the full match count', () => {
    const all = Array.from({ length: 500 }, (_, i) => makeContact(i, { firstName: 'مشتری', lastName: 'ویژه' }));
    const result = searchContactsForPicker(all, 'مشتری');
    expect(result.items).toHaveLength(CONTACT_PICKER_LIMIT);
    expect(result.totalMatches).toBe(500);
    expect(searchContactsForPicker(all, 'مشتری', 7).items).toHaveLength(7);
  });

  it('matches phone numbers with partial digits and Persian digits', () => {
    const byPartial = searchContactsForPicker(tenThousand, '1009999');
    expect(byPartial.items.map((c) => c.id)).toEqual(['ct_9999']);
    const byPersian = searchContactsForPicker(tenThousand, '۰۹۱۲۱۰۰۰۰۰۰');
    expect(byPersian.items.map((c) => c.id)).toEqual(['ct_0']);
  });

  it('returns nothing when no contact matches', () => {
    const result = searchContactsForPicker(tenThousand, 'هیچ‌کدام');
    expect(result.items).toEqual([]);
    expect(result.totalMatches).toBe(0);
  });
});

describe('contactDisplayName', () => {
  it('uses the full name, then the phone, then a fallback', () => {
    expect(contactDisplayName(makeContact(1))).toBe('مخاطب آزمایشی 1');
    expect(contactDisplayName(makeContact(2, { firstName: '', lastName: '' }))).toBe('09121000002');
    expect(contactDisplayName(makeContact(3, { firstName: '', lastName: '', phone: '' }))).toBe('بدون نام');
  });
});
