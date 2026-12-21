export type WriteTask<T> = () => Promise<T> | T;

export interface WriteQueue {
  /** Runs the task after all previous tasks finished. A failed task does not block later tasks. */
  enqueue<T>(task: WriteTask<T>): Promise<T>;
  /** Resolves when all enqueued tasks have settled. */
  idle(): Promise<void>;
}

export function createWriteQueue(): WriteQueue {
  let tail: Promise<unknown> = Promise.resolve();
  return {
    enqueue<T>(task: WriteTask<T>): Promise<T> {
      const run = () => Promise.resolve().then(task);
      const result = tail.then(run, run);
      tail = result.then(
        () => undefined,
        () => undefined,
      );
      return result;
    },
    idle(): Promise<void> {
      return tail.then(() => undefined);
    },
  };
}
