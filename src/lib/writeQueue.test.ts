import { describe, expect, it } from 'vitest';
import { createWriteQueue } from './writeQueue';

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe('createWriteQueue', () => {
  it('runs consecutive writes in order even with different durations', async () => {
    const queue = createWriteQueue();
    const order: string[] = [];
    const first = queue.enqueue(async () => {
      order.push('start-1');
      await delay(25);
      order.push('end-1');
      return 1;
    });
    const second = queue.enqueue(async () => {
      order.push('start-2');
      await delay(5);
      order.push('end-2');
      return 2;
    });
    const third = queue.enqueue(() => {
      order.push('run-3');
      return 3;
    });
    expect(await Promise.all([first, second, third])).toEqual([1, 2, 3]);
    expect(order).toEqual(['start-1', 'end-1', 'start-2', 'end-2', 'run-3']);
    await queue.idle();
  });

  it('reports a failed write without breaking later writes', async () => {
    const queue = createWriteQueue();
    const order: string[] = [];
    const failing = queue.enqueue(async () => {
      order.push('fail');
      throw new Error('disk full');
    });
    const afterFailure = queue.enqueue(async () => {
      order.push('after');
      return 'ok';
    });
    const syncThrow = queue.enqueue(() => {
      throw new Error('sync failure');
    });
    const last = queue.enqueue(() => {
      order.push('last');
      return 'done';
    });
    await expect(failing).rejects.toThrow('disk full');
    await expect(syncThrow).rejects.toThrow('sync failure');
    expect(await afterFailure).toBe('ok');
    expect(await last).toBe('done');
    expect(order).toEqual(['fail', 'after', 'last']);
    await expect(queue.idle()).resolves.toBeUndefined();
  });

  it('keeps resolving idle after failures', async () => {
    const queue = createWriteQueue();
    const failing = queue.enqueue(() => Promise.reject(new Error('nope')));
    await expect(failing).rejects.toThrow('nope');
    await expect(queue.idle()).resolves.toBeUndefined();
  });
});
