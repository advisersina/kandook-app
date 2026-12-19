import type { MessageStatus } from './types';

/**
 * Prevents a late optimistic update from overwriting a native callback result.
 * A failure or delivery confirmation is terminal and never downgraded.
 */
export function mergeMessageStatus(current: MessageStatus, incoming: MessageStatus): MessageStatus {
  if (current === incoming) return current;
  if (current === 'failed' || incoming === 'failed') return 'failed';
  if (current === 'delivered') return 'delivered';
  if (incoming === 'delivered') return 'delivered';
  if (incoming === 'submitted') {
    return current === 'queued' ? 'submitted' : current;
  }
  return incoming;
}
