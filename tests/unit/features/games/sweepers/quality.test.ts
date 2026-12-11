import { describe, it, expect, afterEach, vi } from 'vitest';
import {
  QUALITY_PRESETS, SWEEPERS_QUALITY_KEY, beginQualitySession, loadSweepersQuality, saveSweepersQuality, sessionQuality
} from '../../../../../src/features/games/sweepers/lib/engine/quality';

const fakeStorage = (initial: Record<string, string> = {}): Storage => {
  const data = new Map(Object.entries(initial));
  return {
    getItem: (k: string) => data.get(k) ?? null,
    setItem: (k: string, v: string) => void data.set(k, v),
    removeItem: (k: string) => void data.delete(k),
    clear: () => data.clear(),
    key: () => null,
    get length() { return data.size; }
  };
};

describe('sweepers graphics quality', () => {
  afterEach(() => {
    vi.unstubAllGlobals();
    beginQualitySession('medium');
  });

  it('missing, invalid or unreadable storage falls back to low, the current look', () => {
    expect(loadSweepersQuality()).toBe('low'); // node: no localStorage at all
    vi.stubGlobal('localStorage', fakeStorage());
    expect(loadSweepersQuality()).toBe('low');
    vi.stubGlobal('localStorage', fakeStorage({ [SWEEPERS_QUALITY_KEY]: 'potato' }));
    expect(loadSweepersQuality()).toBe('low');
    vi.stubGlobal('localStorage', { getItem: () => { throw new Error('denied'); } });
    expect(loadSweepersQuality()).toBe('low');
  });

  it('round-trips a saved quality and fixes it for the session', () => {
    vi.stubGlobal('localStorage', fakeStorage());
    saveSweepersQuality('high');
    expect(loadSweepersQuality()).toBe('high');
    expect(beginQualitySession()).toBe('high');
    expect(sessionQuality()).toBe(QUALITY_PRESETS.high);
    // a bad value from an untyped caller never leaves the session without a preset
    expect(beginQualitySession('nope' as never)).toBe('low');
  });

  it('low is today\'s look: no environment map, no PBR, today\'s shadow sizes', () => {
    expect(QUALITY_PRESETS.low).toMatchObject({ envMap: false, pbr: false, sunShadow: 2048, lampShadow: 512, floodShadow: 1024 });
    expect(QUALITY_PRESETS.medium).toMatchObject({ envMap: true, envSize: 128, pbr: true });
  });

  it('next-gen flags: low all off, medium only cheap things, heavy features on high/ultra', () => {
    const off = { postFx: false, clouds: 'off', volumetric: false, ssr: false, detail: false, life: 'off' };
    expect(QUALITY_PRESETS.low).toMatchObject(off);
    expect(QUALITY_PRESETS.medium).toMatchObject({ ...off, clouds: 'lite', life: 'lite' });
    expect(QUALITY_PRESETS.high).toMatchObject({ postFx: true, clouds: 'full', volumetric: true, ssr: false, detail: true, life: 'full' });
    expect(QUALITY_PRESETS.ultra).toMatchObject({ postFx: true, clouds: 'full', detail: true, life: 'full' });
  });
});
