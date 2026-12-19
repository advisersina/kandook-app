import { describe, it, expect } from 'vitest';
import { mergeDuplicateContacts } from './contactMerge';
import type { Campaign, Contact, FollowUp, Occasion } from './types';

const base: Contact = {
  id: 'p1',
  firstName: 'مخاطب',
  lastName: '',
  phone: '09120000101',
  city: '',
  business: '',
  groupId: null,
  createdAt: '2026-01-01T10:00:00.000Z',
  source: 'manual',
  consent: 'pending',
  consentDate: null,
  unsubscribed: false,
  unsubscribedAt: null,
  notes: '',
};

const duplicate: Contact = {
  ...base,
  id: 'd1',
  firstName: 'سارا',
  lastName: 'احمدی',
  city: 'تهران',
  groupId: 'g2',
  groupIds: ['g2', 'g1'],
  tags: ['مشتری', 'ویژه'],
  favorite: true,
  customFields: [{ label: 'کد', value: '۴۲' }],
  notes: 'از فایل قدیمی',
  consent: 'granted',
  consentDate: '2026-02-01T10:00:00.000Z',
  unsubscribed: true,
  unsubscribedAt: '2026-03-01T10:00:00.000Z',
  occasionAutoOptOut: true,
};

describe('contactMerge', () => {
  it('fills empty fields, combines lists, and keeps opt-out and unsubscribe', () => {
    const out = mergeDuplicateContacts({
      primary: { ...base, groupIds: ['g1'], tags: ['قدیمی'], notes: 'یادداشت اول' },
      duplicates: [duplicate],
      conversations: [],
      campaigns: [],
      occasions: [],
      campaignRecipients: [],
      archiveEvents: [],
      sendSchedules: [],
      sendJobs: [],
      followUps: [],
    });

    expect(out.merged.id).toBe('p1');
    expect(out.removedIds).toEqual(['d1']);
    expect(out.merged).toMatchObject({
      firstName: 'سارا',
      lastName: 'احمدی',
      city: 'تهران',
      phone: '09120000101',
      groupId: 'g2',
      favorite: true,
      unsubscribed: true,
      consent: 'granted',
      occasionAutoOptOut: true,
      tags: ['قدیمی', 'مشتری', 'ویژه'],
      notes: 'یادداشت اول\nاز فایل قدیمی',
      customFields: [{ label: 'کد', value: '۴۲' }],
    });
    expect(out.merged.groupIds).toEqual(['g1', 'g2']);
  });

  it('moves linked references to the primary contact', () => {
    const campaign = {
      id: 'camp1',
      audience: { contactIds: ['d1', 'other', 'd1'] },
    } as unknown as Campaign;
    const occasion = { id: 'o1', contactId: 'd1' } as unknown as Occasion;
    const followUp = { id: 'f1', contactId: 'd1' } as unknown as FollowUp;

    const out = mergeDuplicateContacts({
      primary: base,
      duplicates: [duplicate],
      conversations: [{ id: 'cv1', contactId: 'd1' } as never],
      campaigns: [campaign],
      occasions: [occasion],
      campaignRecipients: [{ id: 'r1', contactId: 'd1' } as never],
      archiveEvents: [{ id: 'e1', contactId: 'd1' } as never],
      sendSchedules: [{ id: 's1', contactId: 'd1' } as never],
      sendJobs: [{ id: 'j1', contactId: 'd1' } as never],
      followUps: [followUp],
    });

    expect(out.conversations[0].contactId).toBe('p1');
    expect(out.campaigns[0].audience.contactIds).toEqual(['p1', 'other']);
    expect(out.occasions[0].contactId).toBe('p1');
    expect(out.campaignRecipients[0].contactId).toBe('p1');
    expect(out.archiveEvents[0].contactId).toBe('p1');
    expect(out.sendSchedules[0].contactId).toBe('p1');
    expect(out.sendJobs[0].contactId).toBe('p1');
    expect(out.followUps[0].contactId).toBe('p1');
  });
});
