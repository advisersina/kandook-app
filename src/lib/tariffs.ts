import type { LineType, Operator } from './types';

/** Cost in toman per SMS page, as announced by the operator. Without tax. */
export interface Tariff {
  operator: Operator;
  lineType: LineType;
  persian: number;
  english: number;
}

export const TARIFFS: Tariff[] = [
  { operator: 'همراه اول', lineType: 'دائمی', persian: 16.2, english: 40.4 },
  { operator: 'همراه اول', lineType: 'اعتباری', persian: 19.4, english: 48.4 },
  { operator: 'ایرانسل', lineType: 'دائمی', persian: 20.2, english: 44.4 },
  { operator: 'ایرانسل', lineType: 'اعتباری', persian: 23.4, english: 52.4 },
];

export function findTariff(operator: Operator, lineType: LineType): Tariff | null {
  return TARIFFS.find((t) => t.operator === operator && t.lineType === lineType) ?? null;
}

/** One Persian page = 70 chars; one English (GSM-7) page = 160 chars. */
export const PERSIAN_PAGE_CHARS = 70;
export const ENGLISH_PAGE_CHARS = 160;

/**
 * Cost for a message. When a package is active, cost is zero.
 * encoding 'unicode' => Persian rate; 'gsm7' => English rate.
 */
export function messageCost(
  tariff: Tariff | null,
  encoding: 'gsm7' | 'unicode',
  segments: number,
  packageActive: boolean,
): number {
  if (packageActive) return 0;
  if (!tariff || segments <= 0) return 0;
  const rate = encoding === 'unicode' ? tariff.persian : tariff.english;
  return Math.round(rate * segments * 10) / 10;
}

/** Estimated cost for one message on a SIM. Returns null when no tariff or text is available. */
export function estimateSmsCost(
  sim: { operator: Operator; lineType: LineType } | null | undefined,
  encoding: 'gsm7' | 'unicode',
  segments: number,
  packageActive: boolean,
): number | null {
  if (!sim || segments <= 0) return null;
  const tariff = findTariff(sim.operator, sim.lineType);
  if (!tariff) return null;
  return messageCost(tariff, encoding, segments, packageActive);
}