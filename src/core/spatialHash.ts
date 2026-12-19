export interface SpatialItem {
  x: number;
  y: number;
  r: number;
}

export interface SpatialHashOptions {
  cellSize?: number;
  originX?: number;
  originY?: number;
  cols?: number;
  rows?: number;
}

/**
 * Fixed-grid uniform spatial hash with zero per-frame or per-query allocations.
 * Out-of-bounds coordinates clamp to edge cells so items are never dropped.
 */
export class SpatialHash<T extends SpatialItem> {
  readonly cellSize: number;
  readonly invCellSize: number;
  readonly originX: number;
  readonly originY: number;
  readonly cols: number;
  readonly rows: number;

  private readonly cells: number[][];
  private readonly touchedCells: Int32Array;
  private touchedCount = 0;
  private readonly items: T[] = [];
  private itemCount = 0;
  private seenStamp: Uint32Array;
  private stamp = 1;

  constructor(options: SpatialHashOptions = {}) {
    this.cellSize = options.cellSize ?? 64;
    this.invCellSize = 1 / this.cellSize;
    this.originX = options.originX ?? -128;
    this.originY = options.originY ?? -256;
    this.cols = options.cols ?? 16; // covers [-128, 896]
    this.rows = options.rows ?? 28; // covers [-256, 1536]

    const totalCells = this.cols * this.rows;
    this.cells = new Array<number[]>(totalCells);
    for (let i = 0; i < totalCells; i++) {
      this.cells[i] = [];
    }
    this.touchedCells = new Int32Array(totalCells);
    this.seenStamp = new Uint32Array(512);
  }

  get count(): number {
    return this.itemCount;
  }

  clear(): void {
    for (let i = 0; i < this.touchedCount; i++) {
      this.cells[this.touchedCells[i]!]!.length = 0;
    }
    this.touchedCount = 0;
    this.itemCount = 0;
    this.items.length = 0;
  }

  private clampCol(x: number): number {
    const c = Math.floor((x - this.originX) * this.invCellSize);
    return c < 0 ? 0 : c >= this.cols ? this.cols - 1 : c;
  }

  private clampRow(y: number): number {
    const r = Math.floor((y - this.originY) * this.invCellSize);
    return r < 0 ? 0 : r >= this.rows ? this.rows - 1 : r;
  }

  private nextStamp(): number {
    if (this.stamp === 0xffffffff) {
      this.seenStamp.fill(0);
      this.stamp = 1;
    } else {
      this.stamp++;
    }
    return this.stamp;
  }

  insert(item: T): void {
    const idx = this.itemCount++;
    this.items[idx] = item;
    if (idx >= this.seenStamp.length) {
      const next = new Uint32Array(this.seenStamp.length * 2);
      next.set(this.seenStamp);
      this.seenStamp = next;
    }

    const r = item.r > 0 ? item.r : 0;
    const minCol = this.clampCol(item.x - r);
    const maxCol = this.clampCol(item.x + r);
    const minRow = this.clampRow(item.y - r);
    const maxRow = this.clampRow(item.y + r);

    for (let row = minRow; row <= maxRow; row++) {
      const rowOff = row * this.cols;
      for (let col = minCol; col <= maxCol; col++) {
        const cellIdx = rowOff + col;
        const bucket = this.cells[cellIdx]!;
        if (bucket.length === 0) {
          this.touchedCells[this.touchedCount++] = cellIdx;
        }
        bucket.push(idx);
      }
    }
  }

  rebuild(list: readonly T[]): void {
    this.clear();
    for (let i = 0; i < list.length; i++) {
      this.insert(list[i]!);
    }
  }

  /** Number of items currently registered in grid cell (col, row). */
  getCellCount(col: number, row: number): number {
    if (col < 0 || col >= this.cols || row < 0 || row >= this.rows) return 0;
    return this.cells[row * this.cols + col]!.length;
  }

  /**
   * Queries items overlapping a circle centered at (cx, cy) with radius.
   * When includeItemRadius is true (default), matches dist(center, item) <= radius + item.r.
   * Pass a reusable `out` array in hot paths to avoid allocations.
   */
  queryCircle(
    cx: number,
    cy: number,
    radius: number,
    out: T[] = [],
    includeItemRadius = true,
  ): T[] {
    out.length = 0;
    if (this.itemCount === 0 || radius < 0) return out;

    const minCol = this.clampCol(cx - radius);
    const maxCol = this.clampCol(cx + radius);
    const minRow = this.clampRow(cy - radius);
    const maxRow = this.clampRow(cy + radius);
    const stamp = this.nextStamp();
    const r2Base = radius * radius;

    for (let row = minRow; row <= maxRow; row++) {
      const rowOff = row * this.cols;
      for (let col = minCol; col <= maxCol; col++) {
        const bucket = this.cells[rowOff + col]!;
        for (let i = 0; i < bucket.length; i++) {
          const idx = bucket[i]!;
          if (this.seenStamp[idx] === stamp) continue;
          this.seenStamp[idx] = stamp;

          const item = this.items[idx]!;
          const dx = item.x - cx;
          const dy = item.y - cy;
          const d2 = dx * dx + dy * dy;
          if (includeItemRadius) {
            const sumR = radius + (item.r > 0 ? item.r : 0);
            if (d2 <= sumR * sumR) {
              out.push(item);
            }
          } else if (d2 <= r2Base) {
            out.push(item);
          }
        }
      }
    }
    return out;
  }

  /**
   * Queries items overlapping an axis-aligned rectangle [minX, maxX] x [minY, maxY].
   */
  queryRect(
    minX: number,
    minY: number,
    maxX: number,
    maxY: number,
    out: T[] = [],
    includeItemRadius = true,
  ): T[] {
    out.length = 0;
    if (this.itemCount === 0 || maxX < minX || maxY < minY) return out;

    const minCol = this.clampCol(minX);
    const maxCol = this.clampCol(maxX);
    const minRow = this.clampRow(minY);
    const maxRow = this.clampRow(maxY);
    const stamp = this.nextStamp();

    for (let row = minRow; row <= maxRow; row++) {
      const rowOff = row * this.cols;
      for (let col = minCol; col <= maxCol; col++) {
        const bucket = this.cells[rowOff + col]!;
        for (let i = 0; i < bucket.length; i++) {
          const idx = bucket[i]!;
          if (this.seenStamp[idx] === stamp) continue;
          this.seenStamp[idx] = stamp;

          const item = this.items[idx]!;
          const r = includeItemRadius && item.r > 0 ? item.r : 0;
          if (
            item.x + r >= minX &&
            item.x - r <= maxX &&
            item.y + r >= minY &&
            item.y - r <= maxY
          ) {
            out.push(item);
          }
        }
      }
    }
    return out;
  }

  /**
   * Finds the nearest item within maxRadius (center-to-center distance, optionally expanded by item.r).
   */
  nearest(
    cx: number,
    cy: number,
    maxRadius: number,
    predicate?: (item: T) => boolean,
    includeItemRadius = false,
  ): T | null {
    if (this.itemCount === 0 || maxRadius < 0) return null;

    let best: T | null = null;
    let bestDist2 = Infinity;

    if (!Number.isFinite(maxRadius)) {
      for (let i = 0; i < this.itemCount; i++) {
        const item = this.items[i]!;
        if (predicate && !predicate(item)) continue;
        const dx = item.x - cx;
        const dy = item.y - cy;
        const d2 = dx * dx + dy * dy;
        if (d2 < bestDist2) {
          bestDist2 = d2;
          best = item;
        }
      }
      return best;
    }

    const minCol = this.clampCol(cx - maxRadius);
    const maxCol = this.clampCol(cx + maxRadius);
    const minRow = this.clampRow(cy - maxRadius);
    const maxRow = this.clampRow(cy + maxRadius);
    const stamp = this.nextStamp();
    const maxR2 = maxRadius * maxRadius;

    for (let row = minRow; row <= maxRow; row++) {
      const rowOff = row * this.cols;
      for (let col = minCol; col <= maxCol; col++) {
        const bucket = this.cells[rowOff + col]!;
        for (let i = 0; i < bucket.length; i++) {
          const idx = bucket[i]!;
          if (this.seenStamp[idx] === stamp) continue;
          this.seenStamp[idx] = stamp;

          const item = this.items[idx]!;
          if (predicate && !predicate(item)) continue;

          const dx = item.x - cx;
          const dy = item.y - cy;
          const d2 = dx * dx + dy * dy;
          const limit2 = includeItemRadius
            ? (maxRadius + (item.r > 0 ? item.r : 0)) ** 2
            : maxR2;
          if (d2 <= limit2 && d2 < bestDist2) {
            bestDist2 = d2;
            best = item;
          }
        }
      }
    }
    return best;
  }
}
