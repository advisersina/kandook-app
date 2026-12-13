import type { Campaign, OccasionSend } from './types';
import { dayKey } from './jalali';

/** Number of messages a campaign has already submitted today. */
export function submittedCampaignCount(campaign: Campaign): number {
  return (campaign.stats?.sent ?? 0) + (campaign.stats?.failed ?? 0);
}

/**
 * Total messages submitted on `day` for `simId`, across both occasions and
 * campaigns. This is the single shared daily counter: a campaign and an
 * occasion running on the same SIM/day draw from the same cap.
 */
export function countSendsToday(args: {
  simId: string | null;
  day: string;
  campaigns: Campaign[];
  sends: OccasionSend[];
  excludeCampaignId?: string;
}): number {
  if (!args.simId) return 0;
  let total = 0;
  for (const s of args.sends) {
    if (s.status === 'sent' && s.runDate === args.day && s.simId === args.simId) total += 1;
  }
  for (const c of args.campaigns) {
    if (args.excludeCampaignId && c.id === args.excludeCampaignId) continue;
    if (c.simId !== args.simId) continue;
    if (!c.startedAt) continue;
    if (dayKey(new Date(c.startedAt)) !== args.day) continue;
    total += submittedCampaignCount(c);
  }
  return total;
}

export { dayKey };