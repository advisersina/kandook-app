import type { FollowUp } from './types';
import { uid } from './format';


export interface BuildFollowUpInput {
  existing?: FollowUp | null;
  conversationId: string;
  contactId: string | null;
  phone: string;
  name: string;
  text: string;
  dueAt: string;
  now?: Date;
}

/** Creates a new open follow-up or updates the existing one without losing its history. */
export function buildFollowUp(input: BuildFollowUpInput): FollowUp {
  const now = input.now ?? new Date();
  const at = now.toISOString();
  const existing = input.existing ?? null;
  return {
    id: existing?.id ?? uid('fu'),
    conversationId: input.conversationId,
    contactId: input.contactId,
    phone: input.phone,
    name: input.name,
    text: input.text.trim(),
    dueAt: input.dueAt,
    status: 'open',
    createdAt: existing?.createdAt ?? at,
    updatedAt: at,
    completedAt: null,
    lastSentAt: existing?.lastSentAt ?? null,
  };
}

export function findOpenFollowUp(followUps: FollowUp[], conversationId: string): FollowUp | null {
  return followUps.find((item) => item.status === 'open' && item.conversationId === conversationId) ?? null;
}

/** Closes open follow-ups when the contact replies. */
export function closeOpenFollowUps(
  followUps: FollowUp[],
  conversationId: string,
  at: string,
): { followUps: FollowUp[]; changed: FollowUp[] } {
  const changed: FollowUp[] = [];
  const next = followUps.map((item) => {
    if (item.status !== 'open' || item.conversationId !== conversationId) return item;
    const closed: FollowUp = { ...item, status: 'done', completedAt: at, updatedAt: at };
    changed.push(closed);
    return closed;
  });
  return { followUps: next, changed };
}

export function followUpIsDue(followUp: FollowUp, now: Date = new Date()): boolean {
  if (followUp.status !== 'open') return false;
  const due = new Date(followUp.dueAt).getTime();
  return Number.isFinite(due) && due <= now.getTime();
}

export function countDueFollowUps(followUps: FollowUp[], canUsePlus: boolean, now: Date = new Date()): number {
  if (!canUsePlus) return 0;
  return followUps.filter((item) => followUpIsDue(item, now)).length;
}

export type FollowUpTiming = 'done' | 'paused' | 'due' | 'upcoming';

/** Open follow-ups become paused while Pro is inactive; no reminder is shown then. */
export function followUpTiming(followUp: FollowUp, canUsePlus: boolean, now: Date = new Date()): FollowUpTiming {
  if (followUp.status === 'done') return 'done';
  if (!canUsePlus) return 'paused';
  return followUpIsDue(followUp, now) ? 'due' : 'upcoming';
}
