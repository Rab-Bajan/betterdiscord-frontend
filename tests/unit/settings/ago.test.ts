import { describe, expect, it } from 'vitest';
import { ago } from '../../../src/features/settings/components/adapters';

describe('ago', () => {
  const now = 1_000_000_000;
  it('formats the age of the last speed test', () => {
    expect(ago(now - 20_000, now)).toBe('most');
    expect(ago(now - 2 * 60_000, now)).toBe('2 perce');
    expect(ago(now - 3 * 3_600_000, now)).toBe('3 órája');
    expect(ago(now - 2 * 86_400_000, now)).toBe('2 napja');
    expect(ago(now + 60_000, now)).toBe('most');
  });
});
