import { digitsFa } from './format';

/** Clamps and rounds a progress value to an integer percent from 0 to 100. */
export function normalizeProgressPercent(value: number): number {
  if (!Number.isFinite(value)) return 0;
  return Math.max(0, Math.min(100, Math.round(value)));
}

export interface ProgressAria {
  role: 'progressbar';
  'aria-valuemin': number;
  'aria-valuemax': number;
  'aria-valuenow': number;
  'aria-valuetext': string;
  'aria-label': string;
}

/** Screen-reader attributes for a progress bar, with the percent as Persian text. */
export function progressAria(value: number, label: string): ProgressAria {
  const percent = normalizeProgressPercent(value);
  return {
    role: 'progressbar',
    'aria-valuemin': 0,
    'aria-valuemax': 100,
    'aria-valuenow': percent,
    'aria-valuetext': `${digitsFa(percent)} درصد`,
    'aria-label': label,
  };
}
