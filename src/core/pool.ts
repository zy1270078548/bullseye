/**
 * Zero-GC generic object pool for hot-path simulation and rendering entities.
 */
export class ObjectPool<T> {
  private readonly free: T[] = [];
  private readonly factory: () => T;
  private readonly resetFn: (item: T) => void;
  private activeCount = 0;
  private createdCount = 0;

  constructor(factory: () => T, reset: (item: T) => void, initialCapacity = 0) {
    this.factory = factory;
    this.resetFn = reset;
    for (let i = 0; i < initialCapacity; i++) {
      this.free.push(this.factory());
      this.createdCount++;
    }
  }

  get available(): number {
    return this.free.length;
  }

  get active(): number {
    return this.activeCount;
  }

  get totalCreated(): number {
    return this.createdCount;
  }

  acquire(): T {
    this.activeCount++;
    if (this.free.length > 0) {
      return this.free.pop()!;
    }
    this.createdCount++;
    return this.factory();
  }

  release(item: T): void {
    this.resetFn(item);
    this.free.push(item);
    if (this.activeCount > 0) {
      this.activeCount--;
    }
  }

  releaseAll(list: T[]): void {
    for (let i = 0; i < list.length; i++) {
      this.release(list[i]!);
    }
    list.length = 0;
  }
}

/**
 * O(1) swap-remove dead items in-place without allocating a new array.
 * Returns the number of removed items.
 */
export function compactAlive<T extends { alive: boolean }>(
  list: T[],
  pool?: ObjectPool<T>,
): number {
  let removed = 0;
  let i = 0;
  while (i < list.length) {
    const item = list[i]!;
    if (!item.alive) {
      const last = list.pop()!;
      if (i < list.length) {
        list[i] = last;
      }
      if (pool) {
        pool.release(item);
      }
      removed++;
    } else {
      i++;
    }
  }
  return removed;
}
