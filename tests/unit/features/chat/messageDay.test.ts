import { describe, expect, it } from 'vitest';
import { dayLabel, messageDay } from '../../../../src/features/chat/lib/messageDay';

describe('messageDay', () => {
  const ms = new Date(2026, 11, 10, 14, 2).getTime();
  const midnight = new Date(2026, 11, 10).getTime();

  it('reads the Date.now() prefix of channel and DM ids', () => {
    expect(messageDay(`${ms}-abc123xyz`)).toBe(midnight);
    expect(messageDay(`dm_${ms}_abc123xyz`)).toBe(midnight);
  });

  it('returns null for ids without a timestamp', () => {
    expect(messageDay('welcome-1')).toBeNull();
    expect(messageDay('abc')).toBeNull();
  });

  it('labels today, yesterday and older days', () => {
    const now = new Date(2026, 11, 10, 20);
    expect(dayLabel(midnight, now)).toBe('MA');
    expect(dayLabel(new Date(2026, 11, 9).getTime(), now)).toBe('TEGNAP');
    expect(dayLabel(new Date(2026, 11, 1).getTime(), now)).toMatch(/DEC/);
    expect(dayLabel(new Date(2025, 11, 1).getTime(), now)).toMatch(/2025/);
  });
});
