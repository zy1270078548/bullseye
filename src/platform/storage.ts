const PREFIX = 'bullseye_';

export interface StorageEnvelope<T> {
  version: number;
  data: T;
}

/**
 * Safe localStorage wrapper with namespacing, versioned envelopes, and fallback
 * for Safari private mode or storage quota errors.
 */
export class SafeStorage {
  private readonly memoryFallback = new Map<string, string>();

  getRaw(key: string): string | null {
    const fullKey = PREFIX + key;
    try {
      return window.localStorage.getItem(fullKey);
    } catch {
      return this.memoryFallback.get(fullKey) ?? null;
    }
  }

  setRaw(key: string, value: string): boolean {
    const fullKey = PREFIX + key;
    try {
      window.localStorage.setItem(fullKey, value);
      return true;
    } catch {
      this.memoryFallback.set(fullKey, value);
      return false;
    }
  }

  remove(key: string): void {
    const fullKey = PREFIX + key;
    this.memoryFallback.delete(fullKey);
    try {
      window.localStorage.removeItem(fullKey);
    } catch {
      // Ignore storage access failures.
    }
  }

  readJson<T>(
    key: string,
    expectedVersion: number,
    migrate?: (rawData: unknown, fromVersion: number) => T | null,
  ): T | null {
    const raw = this.getRaw(key);
    if (!raw) return null;
    try {
      const parsed = JSON.parse(raw) as Partial<StorageEnvelope<T>>;
      if (typeof parsed !== 'object' || parsed === null) return null;
      const ver = typeof parsed.version === 'number' ? parsed.version : 0;
      if (ver === expectedVersion && parsed.data !== undefined) {
        return parsed.data;
      }
      if (migrate) {
        return migrate(parsed.data ?? parsed, ver);
      }
      return null;
    } catch {
      return null;
    }
  }

  writeJson<T>(key: string, version: number, data: T): boolean {
    const envelope: StorageEnvelope<T> = { version, data };
    try {
      return this.setRaw(key, JSON.stringify(envelope));
    } catch {
      return false;
    }
  }
}
