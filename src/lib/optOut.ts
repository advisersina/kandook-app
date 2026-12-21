import type { Contact, SuppressionEntry } from './types';
import { normalizePhone, uid } from './format';
import { isOptOutMessage } from './inboxClassifier';

export const OPT_OUT_REASON = 'لغو عضویت با پیام «لغو ۱۱»';

export interface OptOutUndoInfo {
  phone: string;
  contactId: string | null;
  restoreContact: boolean;
  previousUnsubscribedAt: string | null;
  removeSuppressionId: string | null;
}

export interface OptOutPlan {
  phone: string;
  /** True when the sender number is in the contact list. */
  matched: boolean;
  /** Contact after unsubscribing, or null when absent or already unsubscribed. */
  changedContact: Contact | null;
  /** New suppression row, or null when the number was already suppressed. */
  addedSuppression: SuppressionEntry | null;
  undo: OptOutUndoInfo;
  /** True when this message changed a contact or the suppression list. */
  changed: boolean;
}

/**
 * Turns an incoming opt-out message into contact and suppression changes.
 * Returns null when the text is not an opt-out or the sender is not a mobile number.
 */
export function planOptOut(args: {
  sender: string;
  text: string;
  contacts: Contact[];
  suppression: SuppressionEntry[];
  now?: Date;
}): OptOutPlan | null {
  if (!isOptOutMessage(args.text)) return null;
  const phone = normalizePhone(args.sender);
  if (!phone) return null;
  const at = (args.now ?? new Date()).toISOString();
  const contact = args.contacts.find((c) => normalizePhone(c.phone) === phone) ?? null;
  const existingSuppression =
    args.suppression.find(
      (entry) => (normalizePhone(entry.phoneNormalized) ?? entry.phoneNormalized) === phone,
    ) ?? null;
  const changedContact =
    contact && !contact.unsubscribed
      ? { ...contact, unsubscribed: true, unsubscribedAt: at }
      : null;
  const addedSuppression: SuppressionEntry | null = existingSuppression
    ? null
    : {
        id: uid('sup'),
        phoneNormalized: phone,
        reason: OPT_OUT_REASON,
        source: 'opt_out',
        sourceCampaignId: null,
        createdAt: at,
      };
  return {
    phone,
    matched: Boolean(contact),
    changedContact,
    addedSuppression,
    undo: {
      phone,
      contactId: contact?.id ?? null,
      restoreContact: Boolean(changedContact),
      previousUnsubscribedAt: contact?.unsubscribedAt ?? null,
      removeSuppressionId: addedSuppression?.id ?? null,
    },
    changed: Boolean(changedContact || addedSuppression),
  };
}

/** Reverts the changes made by one opt-out plan. Other contacts and suppression rows stay as they are. */
export function applyOptOutUndo(args: {
  contacts: Contact[];
  suppression: SuppressionEntry[];
  undo: OptOutUndoInfo;
}): {
  contacts: Contact[];
  suppression: SuppressionEntry[];
  changedContact: Contact | null;
  removedSuppressionId: string | null;
} {
  const { undo } = args;
  let contacts = args.contacts;
  let suppression = args.suppression;
  let changedContact: Contact | null = null;
  let removedSuppressionId: string | null = null;

  if (undo.restoreContact && undo.contactId) {
    const contact = contacts.find((c) => c.id === undo.contactId);
    if (contact && contact.unsubscribed) {
      changedContact = {
        ...contact,
        unsubscribed: false,
        unsubscribedAt: undo.previousUnsubscribedAt,
      };
      contacts = contacts.map((c) => (c.id === contact.id ? changedContact! : c));
    }
  }
  if (undo.removeSuppressionId && suppression.some((entry) => entry.id === undo.removeSuppressionId)) {
    suppression = suppression.filter((entry) => entry.id !== undo.removeSuppressionId);
    removedSuppressionId = undo.removeSuppressionId;
  }

  return { contacts, suppression, changedContact, removedSuppressionId };
}
