import { describe, expect, it } from 'vitest';
import {
  buildFollowUp,
  closeOpenFollowUps,
  countDueFollowUps,
  findOpenFollowUp,
  followUpIsDue,
  followUpTiming,
} from './followUps';
import type { FollowUp } from './types';

const NOW = new Date('2026-12-18T10:00:00.000Z');

const followUp = (patch: Partial<FollowUp> = {}): FollowUp => ({
  id: 'fu1',
  conversationId: 'cnv1',
  contactId: null,
  phone: '09120000000',
  name: 'مخاطب',
  text: 'سلام، پیگیری می‌کنم.',
  dueAt: '2026-12-18T09:00:00.000Z',
  status: 'open',
  createdAt: '2026-12-17T09:00:00.000Z',
  updatedAt: '2026-12-17T09:00:00.000Z',
  completedAt: null,
  lastSentAt: null,
  ...patch,
});

describe('personal follow-ups', () => {
  it('builds a new follow-up and preserves creation data on edits', () => {
    const created = buildFollowUp({
      conversationId: 'cnv1',
      contactId: 'c1',
      phone: '09120000000',
      name: 'مخاطب',
      text: '  متن پیگیری  ',
      dueAt: NOW.toISOString(),
      now: NOW,
    });
    expect(created.text).toBe('متن پیگیری');
    expect(created.status).toBe('open');
    expect(created.createdAt).toBe(NOW.toISOString());

    const edited = buildFollowUp({
      existing: created,
      conversationId: 'cnv1',
      contactId: 'c1',
      phone: '09120000000',
      name: 'مخاطب',
      text: 'متن تازه',
      dueAt: new Date(NOW.getTime() + 86_400_000).toISOString(),
      now: new Date(NOW.getTime() + 60_000),
    });
    expect(edited.id).toBe(created.id);
    expect(edited.createdAt).toBe(created.createdAt);
    expect(edited.text).toBe('متن تازه');
    expect(edited.dueAt).toBe(new Date(NOW.getTime() + 86_400_000).toISOString());
  });

  it('finds only an open follow-up for the conversation', () => {
    const done = followUp({ id: 'fu_done', status: 'done' });
    const open = followUp({ id: 'fu_open' });
    expect(findOpenFollowUp([done, open], 'cnv1')?.id).toBe('fu_open');
    expect(findOpenFollowUp([done], 'cnv1')).toBeNull();
    expect(findOpenFollowUp([open], 'cnv_other')).toBeNull();
  });

  it('closes open follow-ups for the answered conversation only', () => {
    const at = '2026-12-18T11:00:00.000Z';
    const first = followUp({ id: 'fu1', conversationId: 'cnv1' });
    const second = followUp({ id: 'fu2', conversationId: 'cnv2' });
    const done = followUp({ id: 'fu3', conversationId: 'cnv1', status: 'done' });
    const result = closeOpenFollowUps([first, second, done], 'cnv1', at);
    expect(result.changed.map((item) => item.id)).toEqual(['fu1']);
    expect(result.followUps.find((item) => item.id === 'fu1')).toMatchObject({ status: 'done', completedAt: at, updatedAt: at });
    expect(result.followUps.find((item) => item.id === 'fu2')?.status).toBe('open');
    expect(result.changed).toHaveLength(1);
  });

  it('marks due items only while Pro is active', () => {
    expect(followUpIsDue(followUp(), NOW)).toBe(true);
    expect(followUpIsDue(followUp({ dueAt: '2026-12-18T10:00:01.000Z' }), NOW)).toBe(false);
    expect(followUpIsDue(followUp({ status: 'done' }), NOW)).toBe(false);
    expect(countDueFollowUps([followUp(), followUp({ id: 'fu2', dueAt: '2026-12-19T10:00:00.000Z' })], true, NOW)).toBe(1);
    expect(countDueFollowUps([followUp()], false, NOW)).toBe(0);
  });

  it('pauses reminders when Pro is inactive and restores future ones after renewal', () => {
    const due = followUp();
    const future = followUp({ id: 'fu_future', dueAt: '2026-12-20T10:00:00.000Z' });
    expect(followUpTiming(due, false, NOW)).toBe('paused');
    expect(followUpTiming(due, true, NOW)).toBe('due');
    expect(followUpTiming(future, false, NOW)).toBe('paused');
    expect(followUpTiming(future, true, NOW)).toBe('upcoming');
    expect(followUpTiming(followUp({ status: 'done' }), false, NOW)).toBe('done');
  });
});
