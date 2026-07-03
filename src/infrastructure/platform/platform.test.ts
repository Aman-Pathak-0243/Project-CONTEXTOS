import { describe, expect, it } from 'vitest';
import { SystemClock } from './system-clock';
import { UuidIdGenerator } from './uuid-id-generator';
import { createTimestamp } from '@domain';

describe('SystemClock', () => {
  it('produces a valid, parseable timestamp', () => {
    const now = new SystemClock().now();
    expect(createTimestamp(now).ok).toBe(true);
  });
});

describe('UuidIdGenerator', () => {
  it('produces non-empty, unique ids', () => {
    const gen = new UuidIdGenerator();
    const a = gen.nextId();
    const b = gen.nextId();
    expect(a.length).toBeGreaterThan(0);
    expect(a).not.toBe(b);
  });
});
