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

const unique = (values: string[]) => [...new Set(values)];
const text = (value: string | null | undefined) => (value ?? '').trim();
const pick = (...values: string[]) => values.map(text).find(Boolean) ?? '';

/**
 * Merges duplicate contacts into the primary contact without losing data.
 * Empty fields are filled, lists are combined, unsubscribe/opt-out flags win,
 * and every linked record moves to the primary id.
 */
export function mergeDuplicateContacts(input: ContactMergeInput): ContactMergeOutput {
  const { primary, duplicates } = input;
  const members = [primary, ...duplicates];
  const removedIds = duplicates.map((c) => c.id);
  const removed = new Set(removedIds);

  const firstName =
    text(primary.firstName) && text(primary.firstName) !== 'مخاطب'
      ? text(primary.firstName)
      : pick(...members.map((c) => (text(c.firstName) === 'مخاطب' ? '' : c.firstName)), primary.firstName) || 'مخاطب';

  const groupIds = unique(
    members.flatMap((c) => [c.groupId, ...(c.groupIds ?? [])]).filter((g): g is string => Boolean(g)),
  );
  const groupId = primary.groupId ?? duplicates.find((c) => c.groupId)?.groupId ?? groupIds[0] ?? null;
  const tags = unique(members.flatMap((c) => (c.tags ?? []).map(text).filter(Boolean)));

  const fields = new Map<string, string>();
  members.forEach((c) =>
    (c.customFields ?? []).forEach((field) => {
      const label = field.label.trim();
      if (label && !fields.get(label)) fields.set(label, text(field.value));
    }),
  );

  const unsubscribedMember = members.find((c) => c.unsubscribed);
  const unsubscribed = Boolean(unsubscribedMember);
  let consent = unsubscribedMember?.consent ?? primary.consent;
  if (!unsubscribedMember && consent === 'pending' && members.some((c) => c.consent === 'granted')) {
    consent = 'granted';
  }
  const consentDate =
    consent === 'granted'
      ? members.find((c) => c.consent === 'granted' && c.consentDate)?.consentDate ?? primary.consentDate
      : primary.consentDate;

  const merged: Contact = {
    ...primary,
    firstName,
    lastName: pick(primary.lastName, ...members.map((c) => c.lastName)),
    city: pick(primary.city, ...members.map((c) => c.city)),
    business: pick(primary.business, ...members.map((c) => c.business)),
    groupId,
    groupIds,
    tags,
    favorite: members.some((c) => Boolean(c.favorite)),
    customFields: [...fields.entries()].map(([label, value]) => ({ label, value })),
    notes: unique(members.map((c) => text(c.notes)).filter(Boolean)).join('\n'),
    consent,
    consentDate,
    unsubscribed,
    unsubscribedAt: unsubscribed ? members.map((c) => c.unsubscribedAt).find(Boolean) ?? primary.unsubscribedAt : null,
    occasionAutoOptOut: members.some((c) => Boolean(c.occasionAutoOptOut)),
  };

  const ref = (id: string | null) => (id && removed.has(id) ? primary.id : id);
  const remap = <T extends { contactId: string | null }>(rows: T[]): T[] =>
    rows.map((row) => {
      const contactId = ref(row.contactId);
      return contactId === row.contactId ? row : { ...row, contactId };
    });

  return {
    merged,
    removedIds,
    conversations: remap(input.conversations),
    campaigns: input.campaigns.map((campaign) => {
      const contactIds = unique(campaign.audience.contactIds.map((id) => ref(id) ?? id));
      return contactIds.length === campaign.audience.contactIds.length &&
        contactIds.every((id, index) => id === campaign.audience.contactIds[index])
        ? campaign
        : { ...campaign, audience: { ...campaign.audience, contactIds } };
    }),
    occasions: remap(input.occasions),
    campaignRecipients: remap(input.campaignRecipients),
    archiveEvents: remap(input.archiveEvents),
    sendSchedules: remap(input.sendSchedules),
    sendJobs: remap(input.sendJobs),
    followUps: remap(input.followUps),
  };
}
