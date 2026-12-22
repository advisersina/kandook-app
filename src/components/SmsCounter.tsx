import { digitsFa } from '../lib/format';
import { MAX_SMS_CHARS, MAX_SMS_SEGMENTS, smsLimitInfo } from '../lib/smsLength';

export function smsOverLimitMessage(): string {
  return `متن پیام از سقف ${digitsFa(MAX_SMS_SEGMENTS)} بخش (${digitsFa(MAX_SMS_CHARS)} کاراکتر) بیشتر است. متن را کوتاه کنید و دوباره تلاش کنید.`;
}

/** Shows «chars / limit» and the SMS part count with Persian/English character rules. */
export function SmsLengthCounter({ text }: { text: string }) {
  const info = smsLimitInfo(text);
  return (
    <div className="mt-1.5 flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-[14px] leading-6">
      <span className={`ltr ${info.overLimit ? 'font-medium text-error' : 'text-muted'}`}>
        {digitsFa(info.chars)} / {digitsFa(info.counterLimit)}
      </span>
      {info.overLimit ? (
        <span className="font-medium text-error" role="alert">
          {smsOverLimitMessage()}
        </span>
      ) : (
        <span className="text-muted">
          {digitsFa(info.segments)} بخش پیامک •{' '}
          {info.encoding === 'unicode' ? 'فارسی: ۷۰ کاراکتر' : 'انگلیسی: ۱۶۰ کاراکتر'}
        </span>
      )}
    </div>
  );
}
