import type {
  ArchiveEvent,
  Campaign,
  CampaignRecipient,
  Contact,
  Conversation,
  FollowUp,
  Occasion,
  SendJob,
  SendSchedule,
} from './types';

export interface ContactMergeInput {
  primary: Contact;
  duplicates: Contact[];
  conversations: Conversation[];
  campaigns: Campaign[];
  occasions: Occasion[];
  campaignRecipients: CampaignRecipient[];
  archiveEvents: ArchiveEvent[];
  sendSchedules: SendSchedule[];
  sendJobs: SendJob[];
  followUps: FollowUp[];
}

export interface ContactMergeOutput {
  merged: Contact;
  removedIds: string[];
  conversations: Conversation[];
  campaigns: Campaign[];
  occasions: Occasion[];
  campaignRecipients: CampaignRecipient[];
  archiveEvents: ArchiveEvent[];
  sendSchedules: SendSchedule[];
  sendJobs: SendJob[];
  followUps: FollowUp[];
}

function unique(values: string[]): string[] {
  return [...new Set(values)];
}

function text(value: string | null | undefined): string {
  return (value ?? '').trim();
}

function firstFilled(values: string[]): string {
  return values.find((value) => value.length > 0) ?? '';
}

/**
 * Merges duplicate contact records into one primary contact without losing data.
 * Empty fields are filled from duplicates, lists are combined, and an opt-out or
 * unsubscribe on any record is preserved. Every linked record moves to the primary id.
 */
export function mergeDuplicateContacts(input: ContactMergeInput): ContactMergeOutput {
  const { primary, duplicates } = input;
  const members = [primary, ...duplicates];
  const removedIds = duplicates.map((c) => c.id);
  const removed = new Set(removedIds);

  const realFirstNames = members.map((c) => text(c.firstName)).filter((v) => v && v !== 'مخاطب');
  const firstName =
    text(primary.firstName) && text(primary.firstName) !== 'مخاطب'
      ? text(primary.firstName)
      : firstFilled(realFirstNames) || text(primary.firstName) || 'مخاطب';
  const lastName = firstFilled([text(primary.lastName), ...members.map((c) => text(c.lastName))]);
  const city = firstFilled([text(primary.city), ...members.map((c) => text(c.city))]);
  const business = firstFilled([text(primary.business), ...members.map((c) => text(c.business))]);

  const groupIds = unique(
    members.flatMap((c) => [c.groupId, ...(c.groupIds ?? [])]).filter((g): g is string => Boolean(g)),
  );
  const groupId =
    primary.groupId && groupIds.includes(primary.groupId)
      ? primary.groupId
      : duplicates.find((c) => c.groupId && groupIds.includes(c.groupId))?.groupId ?? groupIds[0] ?? null;
  const tags = unique(members.flatMap((c) => (c.tags ?? []).map((tag) => tag.trim()).filter(Boolean)));

  const fields = new Map<string, string>();
  members.forEach((c) => {
    (c.customFields ?? []).forEach((field) => {
      const label = field.label.trim();
      if (!label) return;
      const value = field.value.trim();
      if (!fields.has(label)) fields.set(label, value);
      else if (!fields.get(label) && value) fields.set(label, value);
    });
  });
  const customFields = [...fields.entries()].map(([label, value]) => ({ label, value }));

  const notes = unique(members.map((c) => text(c.notes)).filter(Boolean)).join('\n');
  const favorite = members.some((c) => Boolean(c.favorite));
  const occasionAutoOptOut = members.some((c) => Boolean(c.occasionAutoOptOut));

  const unsubscribed = members.some((c) => c.unsubscribed);
  const unsubscribedAt = unsubscribed
    ? firstFilled(members.filter((c) => c.unsubscribed).map((c) => c.unsubscribedAt ?? '')) || primary.unsubscribedAt
    : null;

  let consent = primary.consent;
  if (unsubscribed) {
    consent = members.find((c) => c.unsubscribed)?.consent ?? primary.consent;
  } else if (primary.consent === 'pending' && members.some((c) => c.consent === 'granted')) {
    consent = 'granted';
  }
  const consentDate =
    consent === 'granted'
      ? primary.consent === 'granted'
        ? primary.consentDate
        : members.find((c) => c.consent === 'granted')?.consentDate ?? primary.consentDate
      : primary.consentDate;

  const merged: Contact = {
    ...primary,
    firstName,
    lastName,
    city,
    business,
    groupId,
    groupIds,
    tags,
    favorite,
    customFields,
    notes,
    consent,
    consentDate,
    unsubscribed,
    unsubscribedAt,
    occasionAutoOptOut,
  };

  const mapId = (id: string | null): string | null => (id && removed.has(id) ? primary.id : id);

  return {
    merged,
    removedIds,
    conversations: input.conversations.map((c) =>
      c.contactId && removed.has(c.contactId) ? { ...c, contactId: primary.id } : c,
    ),
    campaigns: input.campaigns.map((campaign) => {
      const contactIds = campaign.audience.contactIds;
      const next = unique(contactIds.map((id) => (removed.has(id) ? primary.id : id)));
      const changed = next.length !== contactIds.length || next.some((id, index) => id !== contactIds[index]);
      return changed ? { ...campaign, audience: { ...campaign.audience, contactIds: next } } : campaign;
    }),
    occasions: input.occasions.map((o) => (o.contactId && removed.has(o.contactId) ? { ...o, contactId: primary.id } : o)),
    campaignRecipients: input.campaignRecipients.map((r) =>
      r.contactId && removed.has(r.contactId) ? { ...r, contactId: primary.id } : r,
    ),
    archiveEvents: input.archiveEvents.map((e) =>
      e.contactId && removed.has(e.contactId) ? { ...e, contactId: primary.id } : e,
    ),
    sendSchedules: input.sendSchedules.map((s) => {
      const contactId = mapId(s.contactId);
      return contactId === s.contactId ? s : { ...s, contactId };
    }),
    sendJobs: input.sendJobs.map((j) => {
      const contactId = mapId(j.contactId);
      return contactId === j.contactId ? j : { ...j, contactId };
    }),
    followUps: input.followUps.map((f) => {
      const contactId = mapId(f.contactId);
      return contactId === f.contactId ? f : { ...f, contactId };
    }),
  };
}
