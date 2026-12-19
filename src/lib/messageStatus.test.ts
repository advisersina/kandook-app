import { describe, expect, it } from 'vitest';
import { mergeMessageStatus } from './messageStatus';

describe('mergeMessageStatus', () => {
  it('allows submitted and delivered to move forward', () => {
    expect(mergeMessageStatus('queued', 'submitted')).toBe('submitted');
    expect(mergeMessageStatus('submitted', 'delivered')).toBe('delivered');
  });

  it('does not let a late optimistic submitted overwrite a native failure', () => {
    expect(mergeMessageStatus('failed', 'submitted')).toBe('failed');
    expect(mergeMessageStatus('failed', 'delivered')).toBe('failed');
  });

  it('does not downgrade a delivered message', () => {
    expect(mergeMessageStatus('delivered', 'submitted')).toBe('delivered');
    expect(mergeMessageStatus('delivered', 'queued')).toBe('delivered');
  });

  it('records a failure after submission or delivery', () => {
    expect(mergeMessageStatus('submitted', 'failed')).toBe('failed');
    expect(mergeMessageStatus('delivered', 'failed')).toBe('failed');
  });
});
