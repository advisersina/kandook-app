import type {
  Campaign,
  Contact,
  DueKind,
  Occasion,
  OccasionKind,
  OccasionSend,
  PolicyRule,
  Sim,
} from './types';
import { countSendsToday } from './dailyCounter';
import { formatJalali, renderTemplate } from './format';
import { isWithinSendWindow } from './operatorRules';
import {
  addDaysKey,
  dateToJalaali,
  dayKey,
  daysBetweenKeys,
  safeJalaliDate,
} from './jalali';

/** Occasion timing rules: birthdays only on the day itself; dues may run up to 2 days late. */
export const DUE_LATE_DAYS = 2;

export const KIND_LABELS: Record<Occasion['kind'], string> = {
  birthday: 'تبریک تولد',
  due: 'یادآوری سررسید',
};

export const DUE_LABELS: Record<DueKind, string> = {
  cheque: 'چک',
  installment: 'قسط',
  renewal: 'تمدید خدمات',
};

export type PlannedStatus = 'ready' | 'late' | 'waiting' | 'blocked' | 'missed';

export interface PlannedSend {
  key: string;
  occasionId: string;
  contactId: string | null;
  kind: Occasion['kind'];
  name: string;
  phone: string;
  title: string;
  eventDate: string;
  runDate: string;
  offset: number;
  priority: number;
  lateDays: number;
  status: PlannedStatus;
  reason: string;
  note: string;
  discountCode: string | null;
  messageText: string;
  /** True when this contact turned off automatic occasion messages. */
  autoDisabled: boolean;
}

export interface OccasionPlan {
  rows: PlannedSend[];
  cap: number | null;
  usedToday: number;
  sentToday: OccasionSend[];
  policyTitle: string;
}

const priorityOf = (kind: Occasion['kind']) => (kind === 'due' ? 1 : 2);

/** Deterministic demo code. A real code must come from the server. */
export function demoDiscountCode(phone: string, eventDate: string): string {
  const seed = `${phone}|${eventDate}`;
  let hash = 0;
  for (let i = 0; i < seed.length; i += 1) hash = (hash * 31 + seed.charCodeAt(i)) % 1679616;
  return `KND-${hash.toString(36).toUpperCase().padStart(4, '0')}`;
}

export function renderOccasionMessage(
  occasion: Occasion,
  eventDate: string,
  code: string | null,
  contact?: Contact,
): string {
  const [firstName, ...rest] = occasion.name.split(' ');
  const vars = {
    firstName: contact?.firstName || firstName || 'مشتری',
    lastName: contact?.lastName || rest.join(' '),
    city: contact?.city ?? '',
    business: contact?.business ?? '',
  };
  const base = renderTemplate(occasion.template, vars);
  return base
    .replace(/\{کد_تخفیف\}/g, code ?? '')
    .replace(/\{عنوان\}/g, occasion.title || '')
    .replace(/\{تاریخ\}/g, formatJalali(`${eventDate}T12:00:00`))
    .replace(/[ \t]{2,}/g, ' ')
    .trim();
}

/** One event date for the given Jalali year. */
function occurrence(occasion: Occasion, jy: number): { eventDate: string; note: string } | null {
  if (occasion.kind === 'due' && occasion.jalali.year !== jy) return null;
  const safe = safeJalaliDate(jy, occasion.jalali.month, occasion.jalali.day);
  return { eventDate: dayKey(safe.date), note: safe.note };
}

interface Candidate {
  occasion: Occasion;
  eventDate: string;
  runDate: string;
  offset: number;
  note: string;
}

export function buildOccasionPlan(args: {
  occasions: Occasion[];
  contacts: Contact[];
  sends: OccasionSend[];
  campaigns?: Campaign[];
  sim: Sim | null;
  policy: PolicyRule | null;
  days?: number;
  now?: Date;
  /** When true, rows opted out of automatic sending do not use daily capacity. */
  autoOnly?: boolean;
}): OccasionPlan {
  const { occasions, contacts, sends, campaigns, sim, policy, autoOnly = false } = args;
  const now = args.now ?? new Date();
  const days = args.days ?? 14;
  const today = dayKey(now);
  const currentJy = dateToJalaali(now).jy;
  const inWindow = isWithinSendWindow(now);
  const cap = policy?.dailyLimit ?? null;

  const contactById = new Map(contacts.map((c) => [c.id, c]));
  const sentKeys = new Set(sends.filter((s) => s.status === 'sent').map((s) => s.key));
  const usedToday = countSendsToday({
    simId: sim?.id ?? null,
    day: today,
    campaigns: campaigns ?? [],
    sends,
  });
  const sentToday = sends.filter((s) => s.status === 'sent' && s.runDate === today);
  const window = Array.from({ length: days }, (_, i) => addDaysKey(today, i));
  const windowSet = new Set(window);

  const candidates: Candidate[] = [];
  occasions
    .filter((o) => o.active)
    .forEach((o) => {
      const years = o.kind === 'birthday' ? [currentJy, currentJy + 1] : [o.jalali.year ?? currentJy];
      const seen = new Set<string>();
      years.forEach((jy) => {
        const occ = occurrence(o, jy);
        if (!occ || seen.has(occ.eventDate)) return;
        seen.add(occ.eventDate);
        o.offsets.forEach((offset) => {
          const runDate = addDaysKey(occ.eventDate, -offset);
          if (!windowSet.has(runDate) && runDate !== addDaysKey(today, -1) && runDate !== addDaysKey(today, -2)) return;
          candidates.push({ occasion: o, eventDate: occ.eventDate, runDate, offset, note: occ.note });
        });
      });
    });

  const byDay = new Map<string, Candidate[]>();
  window.forEach((d) => byDay.set(d, []));
  const lateIntoToday: Candidate[] = [];
  const rows: PlannedSend[] = [];

  candidates.forEach((c) => {
    const key = `${c.occasion.id}|${c.eventDate}|${c.offset}`;
    if (sentKeys.has(key)) return;
    if (windowSet.has(c.runDate)) {
      byDay.get(c.runDate)?.push(c);
      return;
    }
    const past = daysBetweenKeys(today, c.runDate);
    if (past > 0) {
      if (c.occasion.kind === 'due' && past <= DUE_LATE_DAYS) lateIntoToday.push(c);
      else if (c.occasion.kind === 'birthday') {
        rows.push(
          rowOf(
            c,
            key,
            0,
            'missed',
            'روز تولد گذشته است؛ ارسال دیرکرد برای تولد مجاز نیست.',
            contactById.get(c.occasion.contactId ?? ''),
          ),
        );
      }
    }
  });

  const sortCandidates = (list: Candidate[]) =>
    [...list].sort(
      (a, b) =>
        priorityOf(a.occasion.kind) - priorityOf(b.occasion.kind) ||
        a.eventDate.localeCompare(b.eventDate) ||
        a.offset - b.offset,
    );

  const usesCapacity = (row: PlannedSend) =>
    (row.status === 'ready' || row.status === 'late') && !(autoOnly && row.autoDisabled);

  const evaluate = (c: Candidate, capacity: number, isToday: boolean): PlannedSend => {
    const key = `${c.occasion.id}|${c.eventDate}|${c.offset}`;
    const lateDays = daysBetweenKeys(today, c.runDate);
    const contact = c.occasion.contactId ? contactById.get(c.occasion.contactId) : undefined;
    const code =
      c.occasion.kind === 'birthday' && c.occasion.discount?.enabled
        ? demoDiscountCode(c.occasion.phone, c.eventDate)
        : null;

    if (contact?.unsubscribed)     return rowOf(c, key, lateDays, 'missed', 'مخاطب لغو عضویت کرده است.', contact, code);
    if (contact && contact.consent !== 'granted')
      return rowOf(c, key, lateDays, 'missed', 'رضایت تبلیغاتی ندارد.', contact, code);

    if (!policy || cap === null)
      return rowOf(c, key, lateDays, 'blocked', 'قاعده اپراتور برای این خط ثبت نشده است.', contact, code);
    if (isToday && !inWindow)
      return rowOf(c, key, lateDays, 'waiting', 'بیرون از بازه مجاز ۰۸:۰۰ تا ۲۰:۰۰.', contact, code);
    if (capacity <= 0)
      return rowOf(
        c,
        key,
        lateDays,
        'blocked',
        'سقف روزانه این خط پر شده است؛ یادآوری‌ها پیش از تبریک‌ها ارسال می‌شوند.',
        contact,
        code,
      );
    return rowOf(c, key, lateDays, lateDays > 0 ? 'late' : 'ready', '', contact, code);
  };

  // Today first: carry-over reminders, then the reminders of the day, then birthdays.
  const todayCandidates = sortCandidates([...lateIntoToday, ...(byDay.get(today) ?? [])]);
  let todayCapacity = cap === null ? 0 : Math.max(0, cap - usedToday);
  todayCandidates.forEach((c) => {
    const result = evaluate(c, todayCapacity, true);
    if (usesCapacity(result)) todayCapacity -= 1;
    rows.push(result);
  });

  window.slice(1).forEach((day) => {
    let capacity = cap === null ? 0 : cap;
    sortCandidates(byDay.get(day) ?? []).forEach((c) => {
      const result = evaluate(c, capacity, false);
      if (usesCapacity(result)) capacity -= 1;
      rows.push(result);
    });
  });

  rows.sort((a, b) => a.runDate.localeCompare(b.runDate) || a.priority - b.priority);

  return {
    rows,
    cap,
    usedToday,
    sentToday,
    policyTitle: policy ? `${policy.operator} — سقف روزانه ${cap?.toLocaleString('fa-IR')}` : 'قاعده ثبت نشده',
  };
}

/** Ready or late rows scheduled for today, including rows reserved for manual send. */
export function occasionRowsToday(plan: OccasionPlan, now: Date = new Date()): PlannedSend[] {
  const today = dayKey(now);
  return plan.rows.filter(
    (row) => row.runDate === today && (row.status === 'ready' || row.status === 'late'),
  );
}

function rowOf(
  c: Candidate,
  key: string,
  lateDays: number,
  status: PlannedStatus,
  reason: string,
  contact?: Contact,
  code?: string | null,
): PlannedSend {
  const discountCode = code === undefined ? null : code;
  return {
    key,
    occasionId: c.occasion.id,
    contactId: c.occasion.contactId ?? null,
    kind: c.occasion.kind,
    name: c.occasion.name,
    phone: c.occasion.phone,
    title: c.occasion.kind === 'due' ? c.occasion.title : 'تولد',
    eventDate: c.eventDate,
    runDate: c.runDate,
    offset: c.offset,
    priority: priorityOf(c.occasion.kind),
    lateDays,
    status,
    reason,
    note: c.note,
    discountCode,
    messageText: renderOccasionMessage(c.occasion, c.eventDate, discountCode, contact),
    autoDisabled: Boolean(contact?.occasionAutoOptOut),
  };
}

export interface UpcomingOccasion {
  occasionId: string;
  kind: OccasionKind;
  contactId: string | null;
  phone: string;
  name: string;
  title: string;
  eventDate: string;
  /** 0 means today. */
  daysUntil: number;
  autoDisabled: boolean;
}

/** Active occasions and due reminders that fall in the next `days` days (today included). */
export function upcomingOccasions(args: {
  occasions: Occasion[];
  contacts: Contact[];
  days?: number;
  now?: Date;
}): UpcomingOccasion[] {
  const now = args.now ?? new Date();
  const days = Math.max(0, args.days ?? 14);
  const today = dayKey(now);
  const lastDay = addDaysKey(today, days);
  const currentJy = dateToJalaali(now).jy;
  const contactById = new Map(args.contacts.map((c) => [c.id, c]));
  const seen = new Set<string>();
  const out: UpcomingOccasion[] = [];

  args.occasions
    .filter((o) => o.active)
    .forEach((o) => {
      const years = o.kind === 'birthday' ? [currentJy, currentJy + 1] : [o.jalali.year ?? currentJy];
      years.forEach((jy) => {
        const occ = occurrence(o, jy);
        if (!occ || occ.eventDate < today || occ.eventDate > lastDay) return;
        const key = `${o.id}|${occ.eventDate}`;
        if (seen.has(key)) return;
        seen.add(key);
        const contact = o.contactId ? contactById.get(o.contactId) : undefined;
        const fullName = contact ? `${contact.firstName} ${contact.lastName}`.trim() : '';
        out.push({
          occasionId: o.id,
          kind: o.kind,
          contactId: o.contactId ?? null,
          phone: o.phone,
          name: fullName || o.name,
          title: o.kind === 'due' ? o.title || 'سررسید' : 'تولد',
          eventDate: occ.eventDate,
          daysUntil: Math.max(0, daysBetweenKeys(occ.eventDate, today)),
          autoDisabled: Boolean(contact?.occasionAutoOptOut),
        });
      });
    });

  return out.sort(
    (a, b) =>
      a.eventDate.localeCompare(b.eventDate) ||
      priorityOf(a.kind) - priorityOf(b.kind) ||
      a.name.localeCompare(b.name, 'fa'),
  );
}

export const STATUS_LABELS: Record<PlannedStatus, string> = {
  ready: 'آماده ارسال',
  late: 'با دیرکرد',
  waiting: 'در انتظار بازه ارسال',
  blocked: 'متوقف: سقف روزانه',
  missed: 'از دست رفته',
};

export const OFFSET_LABELS: Record<number, string> = {
  0: 'روز رویداد',
  1: '۱ روز قبل',
  2: '۲ روز قبل',
  3: '۳ روز قبل',
  4: '۴ روز قبل',
  5: '۵ روز قبل',
};

export function offsetLabel(offset: number): string {
  return OFFSET_LABELS[offset] ?? `${offset} روز قبل`;
}
