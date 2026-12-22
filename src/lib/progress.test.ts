import { describe, expect, it } from 'vitest';
import { normalizeProgressPercent, progressAria } from './progress';

describe('normalizeProgressPercent', () => {
  it('rounds and clamps values to 0..100', () => {
    expect(normalizeProgressPercent(0)).toBe(0);
    expect(normalizeProgressPercent(12.4)).toBe(12);
    expect(normalizeProgressPercent(12.6)).toBe(13);
    expect(normalizeProgressPercent(100)).toBe(100);
    expect(normalizeProgressPercent(-5)).toBe(0);
    expect(normalizeProgressPercent(140)).toBe(100);
    expect(normalizeProgressPercent(Number.NaN)).toBe(0);
    expect(normalizeProgressPercent(Number.POSITIVE_INFINITY)).toBe(0);
  });
});

describe('progressAria', () => {
  it('returns full ARIA attributes with a Persian percent text', () => {
    expect(progressAria(37.6, 'پیشرفت ارسال کمپین')).toEqual({
      role: 'progressbar',
      'aria-valuemin': 0,
      'aria-valuemax': 100,
      'aria-valuenow': 38,
      'aria-valuetext': '۳۸ درصد',
      'aria-label': 'پیشرفت ارسال کمپین',
    });
  });

  it('clamps out-of-range values in ARIA attributes too', () => {
    const over = progressAria(150, 'میزان پیشرفت');
    expect(over['aria-valuenow']).toBe(100);
    expect(over['aria-valuetext']).toBe('۱۰۰ درصد');
    const under = progressAria(-10, 'میزان پیشرفت');
    expect(under['aria-valuenow']).toBe(0);
    expect(under['aria-valuetext']).toBe('۰ درصد');
  });
});
