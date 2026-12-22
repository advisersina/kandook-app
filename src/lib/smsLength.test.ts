import { describe, expect, it } from 'vitest';
import { MAX_SMS_CHARS, isOverSmsLimit, smsEstimate, smsLimitInfo } from './smsLength';
import { smsEstimate as formatSmsEstimate } from './format';

describe('smsEstimate', () => {
  it('handles a short Persian message as one Unicode segment', () => {
    const result = smsEstimate('سلام');
    expect(result).toMatchObject({ chars: 4, segments: 1, encoding: 'unicode', perSegment: 70 });
    expect(formatSmsEstimate('سلام')).toEqual(result);
  });

  it('handles the 70-character Persian boundary', () => {
    const exact = 'م'.repeat(70);
    expect(smsEstimate(exact)).toMatchObject({ chars: 70, segments: 1, encoding: 'unicode' });
    const over = 'م'.repeat(71);
    expect(smsEstimate(over)).toMatchObject({ chars: 71, segments: 2, encoding: 'unicode', perSegment: 67 });
  });

  it('handles the 160-character English boundary', () => {
    const exact = 'a'.repeat(160);
    expect(smsEstimate(exact)).toMatchObject({ chars: 160, segments: 1, encoding: 'gsm7', perSegment: 160 });
    const over = 'a'.repeat(161);
    expect(smsEstimate(over)).toMatchObject({ chars: 161, segments: 2, encoding: 'gsm7', perSegment: 153 });
  });

  it('counts multi-part messages with 67/153 characters per extra part', () => {
    expect(smsEstimate('م'.repeat(300)).segments).toBe(Math.ceil(300 / 67));
    expect(smsEstimate('a'.repeat(306)).segments).toBe(2);
    expect(smsEstimate('a'.repeat(307)).segments).toBe(3);
    expect(smsEstimate('')).toMatchObject({ chars: 0, segments: 0 });
  });
});

describe('smsLimitInfo', () => {
  it('uses 700 as the Persian counter limit and 1400 as the max length', () => {
    const persian = smsLimitInfo('م'.repeat(123));
    expect(persian.counterLimit).toBe(700);
    expect(persian.overLimit).toBe(false);
    expect(persian.segments).toBe(2);
    const english = smsLimitInfo('a'.repeat(123));
    expect(english.counterLimit).toBe(MAX_SMS_CHARS);
    expect(english.segments).toBe(1);
  });

  it('accepts exactly 1400 characters and rejects more', () => {
    const exact = smsLimitInfo('a'.repeat(1400));
    expect(exact.chars).toBe(1400);
    expect(exact.overLimit).toBe(false);
    expect(isOverSmsLimit('a'.repeat(1400))).toBe(false);

    const over = smsLimitInfo('م'.repeat(1401));
    expect(over.chars).toBe(1401);
    expect(over.overLimit).toBe(true);
    expect(over.segments).toBe(Math.ceil(1401 / 67));
    expect(isOverSmsLimit('م'.repeat(1401))).toBe(true);
  });

  it('rejects a Persian text that needs more than 10 parts', () => {
    // Multi-part Unicode messages use 67 characters per part: 10 * 67 = 670.
    expect(smsLimitInfo('م'.repeat(670)).overLimit).toBe(false);
    const extra = smsLimitInfo('م'.repeat(671));
    expect(extra.segments).toBe(11);
    expect(extra.overLimit).toBe(true);
  });
});
