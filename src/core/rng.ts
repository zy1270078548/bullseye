function hashSalt(base: number, salt: string | number): number {
  let h = (base ^ 0x811c9dc5) >>> 0;
  if (typeof salt === 'number') {
    h = Math.imul(h ^ (salt >>> 0), 0x01000193) >>> 0;
  } else {
    for (let i = 0; i < salt.length; i++) {
      h = Math.imul(h ^ salt.charCodeAt(i), 0x01000193) >>> 0;
    }
  }
  // Avalanche mix (splitmix32 finalizer)
  h ^= h >>> 16;
  h = Math.imul(h, 0x85ebca6b) >>> 0;
  h ^= h >>> 13;
  h = Math.imul(h, 0xc2b2ae35) >>> 0;
  h ^= h >>> 16;
  return h >>> 0;
}

/**
 * Deterministic mulberry32 PRNG with state export/import and independent fork streams.
 */
export class Rng {
  private state: number;

  constructor(seed: number) {
    this.state = seed >>> 0;
  }

  static fromState(state: number): Rng {
    return new Rng(state >>> 0);
  }

  getState(): number {
    return this.state >>> 0;
  }

  setState(state: number): void {
    this.state = state >>> 0;
  }

  /** Uniform float in [0, 1). */
  next(): number {
    this.state = (this.state + 0x6d2b79f5) | 0;
    let t = this.state;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  }

  /** Uniform float in [min, max). */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }

  /** Uniform integer in [min, max] (inclusive). */
  int(min: number, max: number): number {
    const lo = Math.ceil(min);
    const hi = Math.floor(max);
    if (hi <= lo) return lo;
    return lo + Math.floor(this.next() * (hi - lo + 1));
  }

  /** Returns true with probability p in [0, 1]. */
  chance(p: number): boolean {
    if (p <= 0) return false;
    if (p >= 1) return true;
    return this.next() < p;
  }

  /** Uniform random element from a non-empty array. */
  pick<T>(items: readonly T[]): T | undefined {
    if (items.length === 0) return undefined;
    return items[Math.floor(this.next() * items.length)];
  }

  /** Weighted random pick; zero allocations. */
  weighted<T>(items: readonly T[], weights: readonly number[]): T | undefined {
    const len = Math.min(items.length, weights.length);
    if (len === 0) return undefined;
    let total = 0;
    for (let i = 0; i < len; i++) {
      const w = weights[i]!;
      if (w > 0) total += w;
    }
    if (total <= 0) return undefined;
    let r = this.next() * total;
    let lastValid = -1;
    for (let i = 0; i < len; i++) {
      const w = weights[i]!;
      if (w <= 0) continue;
      lastValid = i;
      r -= w;
      if (r < 0) return items[i];
    }
    return lastValid >= 0 ? items[lastValid] : undefined;
  }

  /** In-place Fisher-Yates shuffle. */
  shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = items[i]!;
      items[i] = items[j]!;
      items[j] = tmp;
    }
    return items;
  }

  /**
   * Derives an independent child RNG stream from current state and salt
   * without mutating the parent stream.
   */
  fork(salt: string | number): Rng {
    return new Rng(hashSalt(this.state, salt));
  }
}
