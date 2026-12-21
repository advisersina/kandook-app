import { describe, expect, it } from 'vitest';
import type { Contact, SuppressionEntry } from './types';
import { applyOptOutUndo, OPT_OUT_REASON, planOptOut } from './optOut';
import { isOptOutMessage } from './inboxClassifier';

const NOW = new Date('2026-12-21T10:00:00.000Z');

function makeContact(patch: Partial<Contact> = {}): Contact {
  return {
    id: 'ct1',
    firstName: 'سارا',
    lastName: 'احمدی',
    phone: '09121234567',
    city: '',
    business: '',
    groupId: null,
    createdAt: '',
    source: 'manual',
    consent: 'granted',
    consentDate: null,
    unsubscribed: false,
    unsubscribedAt: null,
    notes: '',
    ...patch,
  };
}

describe('opt-out message «لغو ۱۱»', () => {
  it('detects the opt-out phrase with Persian and English digits', () => {
    expect(isOptOutMessage('لغو ۱۱')).toBe(true);
    expect(isOptOutMessage('لغو 11')).toBe(true);
    expect(isOptOutMessage('لغو11')).toBe(true);
    expect(isOptOutMessage('پیام تبلیغاتی؛ لغو ۱۱.')).toBe(true);
    expect(isOptOutMessage('لغو ۱۱۲')).toBe(false);
    expect(isOptOutMessage('سلام')).toBe(false);
  });

  it('unsubscribes a known contact and adds a suppression row', () => {
    const contact = makeContact();
    const plan = planOptOut({
      sender: '09121234567',
      text: 'لغو ۱۱',
      contacts: [contact],
      suppression: [],
      now: NOW,
    });
    expect(plan).not.toBeNull();
    expect(plan!.matched).toBe(true);
    expect(plan!.changed).toBe(true);
    expect(plan!.changedContact).toMatchObject({
      id: contact.id,
      unsubscribed: true,
      unsubscribedAt: NOW.toISOString(),
    });
    expect(plan!.addedSuppression).toMatchObject({
      phoneNormalized: '09121234567',
      reason: OPT_OUT_REASON,
      source: 'opt_out',
    });
    expect(plan!.undo).toEqual({
      phone: '09121234567',
      contactId: contact.id,
      restoreContact: true,
      previousUnsubscribedAt: null,
      removeSuppressionId: plan!.addedSuppression!.id,
    });
  });

  it('recognizes the opt-out phrase in the middle of a sentence', () => {
    const plan = planOptOut({
      sender: '09121234567',
      text: 'سلام، لطفاً برای توقف پیام‌ها لغو ۱۱ را بفرستید.',
      contacts: [makeContact()],
      suppression: [],
      now: NOW,
    });
    expect(plan).not.toBeNull();
    expect(plan!.changedContact?.unsubscribed).toBe(true);
    expect(plan!.addedSuppression?.source).toBe('opt_out');
  });

  it('only adds a suppression row for an unknown number', () => {
    const plan = planOptOut({
      sender: '09350000000',
      text: 'لغو 11',
      contacts: [makeContact()],
      suppression: [],
      now: NOW,
    });
    expect(plan).not.toBeNull();
    expect(plan!.matched).toBe(false);
    expect(plan!.changedContact).toBeNull();
    expect(plan!.addedSuppression).toMatchObject({
      phoneNormalized: '09350000000',
      source: 'opt_out',
    });
    expect(plan!.undo).toMatchObject({
      contactId: null,
      restoreContact: false,
      removeSuppressionId: plan!.addedSuppression!.id,
    });
  });

  it('does not change anything when the contact is already unsubscribed and suppressed', () => {
    const contact = makeContact({ unsubscribed: true, unsubscribedAt: '2026-12-01T00:00:00.000Z' });
    const suppression: SuppressionEntry[] = [
      {
        id: 'sup_old',
        phoneNormalized: '09121234567',
        reason: 'دستی',
        source: 'manual',
        sourceCampaignId: null,
        createdAt: '2026-12-01T00:00:00.000Z',
      },
    ];
    const plan = planOptOut({
      sender: '09121234567',
      text: 'لغو ۱۱',
      contacts: [contact],
      suppression,
      now: NOW,
    });
    expect(plan).not.toBeNull();
    expect(plan!.changed).toBe(false);
    expect(plan!.changedContact).toBeNull();
    expect(plan!.addedSuppression).toBeNull();
    expect(plan!.undo).toMatchObject({ restoreContact: false, removeSuppressionId: null });
  });

  it('ignores non-opt-out text and non-mobile senders', () => {
    expect(
      planOptOut({ sender: '09121234567', text: 'سلام', contacts: [], suppression: [], now: NOW }),
    ).toBeNull();
    expect(
      planOptOut({ sender: '100060', text: 'لغو ۱۱', contacts: [], suppression: [], now: NOW }),
    ).toBeNull();
  });

  it('undo restores the contact and removes the added suppression row', () => {
    const contact = makeContact();
    const plan = planOptOut({
      sender: '09121234567',
      text: 'لغو ۱۱',
      contacts: [contact],
      suppression: [],
      now: NOW,
    })!;
    const result = applyOptOutUndo({
      contacts: [plan.changedContact!],
      suppression: [plan.addedSuppression!],
      undo: plan.undo,
    });
    expect(result.changedContact).toMatchObject({
      id: contact.id,
      unsubscribed: false,
      unsubscribedAt: null,
    });
    expect(result.contacts[0].unsubscribed).toBe(false);
    expect(result.removedSuppressionId).toBe(plan.addedSuppression!.id);
    expect(result.suppression).toEqual([]);
  });

  it('undo of an unknown number removes only its suppression row', () => {
    const other: SuppressionEntry = {
      id: 'sup_other',
      phoneNormalized: '09361111111',
      reason: 'دستی',
      source: 'manual',
      sourceCampaignId: null,
      createdAt: '2026-12-01T00:00:00.000Z',
    };
    const plan = planOptOut({
      sender: '09350000000',
      text: 'لغو ۱۱',
      contacts: [],
      suppression: [other],
      now: NOW,
    })!;
    const result = applyOptOutUndo({
      contacts: [],
      suppression: [plan.addedSuppression!, other],
      undo: plan.undo,
    });
    expect(result.changedContact).toBeNull();
    expect(result.removedSuppressionId).toBe(plan.addedSuppression!.id);
    expect(result.suppression).toEqual([other]);
  });
});
