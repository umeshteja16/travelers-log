import { describe, expect, it } from 'vitest';
import { OperationQueue } from './operation-queue';

describe('OperationQueue', () => {
  it('runs writes in submission order even when timing differs', async () => {
    const queue = new OperationQueue(); const order: number[] = [];
    await Promise.all([
      queue.enqueue(async () => { await new Promise((resolve) => setTimeout(resolve, 10)); order.push(1); }),
      queue.enqueue(async () => { order.push(2); }),
    ]);
    expect(order).toEqual([1, 2]);
  });
});
