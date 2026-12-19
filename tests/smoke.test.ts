import { describe, expect, it } from 'vitest';

describe('project setup', () => {
  it('runs vitest in node environment', () => {
    expect(typeof window).toBe('undefined');
    expect(1 + 1).toBe(2);
  });
});
