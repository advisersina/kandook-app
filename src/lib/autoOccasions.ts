import type { OccasionSend } from './types';
import { occasionRowsToday, type OccasionPlan, type PlannedSend } from './occasions';
import { uid } from './format';

/** Today's rows that automatic sending may handle. Other rows stay for preview/manual use. */
export function autoOccasionRows(
  plan: OccasionPlan,
  sends: OccasionSend[],
  now: Date = new Date(),
): PlannedSend[] {
  const recordedKeys = new Set(sends.map((send) => send.key));
  return occasionRowsToday(plan, now).filter((row) => !row.autoDisabled && !recordedKeys.has(row.key));
}

export function makeOccasionSendRecord(
  row: PlannedSend,
  simId: string | null,
  status: OccasionSend['status'],
  at: string,
): OccasionSend {
  return {
    id: uid('snd'),
    key: row.key,
    occasionId: row.occasionId,
    kind: row.kind,
    phone: row.phone,
    name: row.name,
    eventDate: row.eventDate,
    runDate: row.runDate,
    offset: row.offset,
    status,
    lateDays: row.lateDays,
    discountCode: row.discountCode,
    messageText: row.messageText,
    simId,
    at,
  };
}
