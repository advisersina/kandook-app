/** SMS length and segment calculation. Pure functions, no external data. */

export const MAX_SMS_CHARS = 1400;
export const MAX_SMS_SEGMENTS = 10;

export type SmsEncoding = 'gsm7' | 'unicode';

export interface SmsEstimate {
  chars: number;
  segments: number;
  encoding: SmsEncoding;
  perSegment: number;
  remaining: number;
}

const GSM_RE =
  /^[A-Za-z0-9 \r\n@£$¥èéùìòÇØøÅåΔ_ΦΓΛΩΠΨΣΘΞÆæßÉ!"#¤%&'()*+,\-./:;<=>?¡ÄÖÑÜ§¿äöñüà^{}\\[~\]|€]*$/;

/** Estimates encoding, characters and SMS parts. Persian/other Unicode text uses 70 chars for one part and 67 for each extra part. */
export function smsEstimate(text: string): SmsEstimate {
  const chars = Array.from(text).length;
  const encoding: SmsEncoding = GSM_RE.test(text) ? 'gsm7' : 'unicode';
  const single = encoding === 'gsm7' ? 160 : 70;
  const multi = encoding === 'gsm7' ? 153 : 67;
  const segments = chars === 0 ? 0 : chars <= single ? 1 : Math.ceil(chars / multi);
  const perSegment = segments <= 1 ? single : multi;
  const used = chars % perSegment;
  const remaining = chars === 0 ? single : segments <= 1 ? single - chars : perSegment - used;
  return { chars, segments, encoding, perSegment, remaining };
}

export interface SmsLimitInfo extends SmsEstimate {
  /** True when the text is longer than the allowed maximum. */
  overLimit: boolean;
  /** Counter denominator: 700 for Persian/Unicode and 1400 for GSM-7. */
  counterLimit: number;
  maxChars: number;
}

export function smsLimitInfo(text: string): SmsLimitInfo {
  const estimate = smsEstimate(text);
  const counterLimit = Math.min(
    MAX_SMS_CHARS,
    MAX_SMS_SEGMENTS * (estimate.encoding === 'gsm7' ? 160 : 70),
  );
  return {
    ...estimate,
    overLimit: estimate.chars > MAX_SMS_CHARS || estimate.segments > MAX_SMS_SEGMENTS,
    counterLimit,
    maxChars: MAX_SMS_CHARS,
  };
}

export function isOverSmsLimit(text: string): boolean {
  return smsLimitInfo(text).overLimit;
}
