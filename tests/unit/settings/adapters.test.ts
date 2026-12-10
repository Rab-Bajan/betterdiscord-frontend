import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  keyCapLabel, readArenaSettings, saveArenaBinding, saveArenaQuality, saveArenaSound, saveArenaVoice, updateSweepersAudio
} from '../../../src/features/settings/components/adapters';
import { BINDINGS_KEY, DEFAULT_BINDINGS, loadBindings } from '../../../src/features/games/arena/lib/GameClient';
import { AUDIO_SETTINGS_KEY, DEFAULT_AUDIO_SETTINGS, loadAudioSettings } from '../../../src/features/games/sweepers/lib/audio/settings';
import { loadMuted, saveMuted } from '../../../src/features/games/empire/lib/empireAudio';

let store: Map<string, string>;
beforeEach(() => {
  store = new Map();
  const localStorage = {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => { store.set(k, String(v)); },
    removeItem: (k: string) => { store.delete(k); }
  };
  vi.stubGlobal('localStorage', localStorage);
  vi.stubGlobal('window', { localStorage });
});
afterEach(() => vi.unstubAllGlobals());

describe('arena adapter', () => {
  it('reads the defaults GameView uses on an empty store', () => {
    expect(readArenaSettings()).toEqual({ quality: 'medium', voice: 'all', sound: true, bindings: DEFAULT_BINDINGS });
  });

  it('keybind round-trip: stored in the SettingsPanel format and read back by the game client', () => {
    const next = saveArenaBinding(loadBindings(), 'jump', 'KeyF');
    expect(next.jump).toBe('KeyF');
    expect(JSON.parse(store.get(BINDINGS_KEY)!)).toEqual({ ...DEFAULT_BINDINGS, jump: 'KeyF' });
    expect(loadBindings()).toEqual(next);
    expect(readArenaSettings().bindings.jump).toBe('KeyF');
  });

  it('quality, voice and sound use the game keys and values', () => {
    saveArenaQuality('ultra');
    saveArenaVoice('team');
    saveArenaSound(false);
    expect(store.get('sudswar_quality')).toBe('ultra');
    expect(store.get('sudswar_voice')).toBe('team');
    expect(store.get('sudswar_sound')).toBe('off');
    expect(readArenaSettings()).toMatchObject({ quality: 'ultra', voice: 'team', sound: false });
  });

  it('an unknown stored quality falls back to medium, like GameView', () => {
    store.set('sudswar_quality', 'potato');
    expect(readArenaSettings().quality).toBe('medium');
  });

  it('key caps', () => {
    expect(['KeyW', 'Digit1', 'Space', 'ShiftLeft', 'ControlRight', 'ArrowLeft'].map(keyCapLabel))
      .toEqual(['W', '1', 'Space', 'Shift', 'Ctrl', 'ArrowLeft']);
  });
});

describe('sweepers adapter', () => {
  it('saves a slider change and the game loads it back', () => {
    const next = updateSweepersAudio(DEFAULT_AUDIO_SETTINGS, { music: 25, muted: true });
    expect(next).toEqual({ ...DEFAULT_AUDIO_SETTINGS, music: 25, muted: true });
    expect(loadAudioSettings()).toEqual(next);
  });

  it('clamps out-of-range values through the sweepers guard', () => {
    const next = updateSweepersAudio(DEFAULT_AUDIO_SETTINGS, { sfx: 140, voice: -5 });
    expect(next.sfx).toBe(100);
    expect(next.voice).toBe(0);
    expect(JSON.parse(store.get(AUDIO_SETTINGS_KEY)!)).toMatchObject({ sfx: 100, voice: 0 });
  });
});

describe('empire mute', () => {
  it('round-trips', () => {
    expect(loadMuted()).toBe(false);
    saveMuted(true);
    expect(store.get('empire:muted')).toBe('1');
    expect(loadMuted()).toBe(true);
  });
});
