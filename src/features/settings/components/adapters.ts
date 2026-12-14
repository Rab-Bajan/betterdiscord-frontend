// Storage adapters for the Settings page. They read and write the same localStorage keys, in the same
// format, as the in-game panels (arena GameView/SettingsPanel, sweepers audio panel), so both stay in sync.
import {
  BINDINGS_KEY, DEFAULT_BINDINGS, QUALITY_KEY, QUALITY_PRESETS, SOUND_KEY, VOICE_KEY,
  loadBindings, soundEnabled, type KeyBindings
} from '../../games/arena/lib/GameClient';
import { parseAudioSettings, saveAudioSettings, type AudioSettings } from '../../games/sweepers/lib/audio/settings';
import { QUALITY_PRESETS as SWEEPERS_PRESETS, SWEEPERS_QUALITIES } from '../../games/sweepers/lib/engine/quality';

export type ArenaAction = keyof KeyBindings;

/** Same labels as arena/components/menu/SettingsPanel.tsx (not exported there). */
export const ARENA_KEY_LABELS: Record<ArenaAction, string> = {
  forward: 'Előre', back: 'Hátra', left: 'Balra', right: 'Jobbra', jump: 'Ugrás',
  sprint: 'Sprint / nitró', ability: 'Képesség / tárgy', interact: 'Interakció', emote: 'Emote'
};

export const ARENA_VOICE_MODES = [
  { value: 'all', label: 'Mindenki hallható' },
  { value: 'team', label: 'Csak a csapat' },
  { value: 'proximity', label: 'Közelség alapján' }
] as const;

export type ArenaQuality = keyof typeof QUALITY_PRESETS;
export const ARENA_QUALITIES = (Object.keys(QUALITY_PRESETS) as ArenaQuality[]).map((value) => ({ value, label: QUALITY_PRESETS[value].label }));

const write = (key: string, value: string): void => {
  try { localStorage.setItem(key, value); } catch { /* csak kényelmi beállítás */ }
};

export interface ArenaSettings {
  quality: ArenaQuality;
  voice: string;
  sound: boolean;
  bindings: KeyBindings;
}

/** Mirrors GameView's readQuality / readStored and the client's loadBindings / soundEnabled. */
export function readArenaSettings(): ArenaSettings {
  let quality: ArenaQuality = 'medium';
  let voice = 'all';
  try {
    const q = localStorage.getItem(QUALITY_KEY);
    if (q !== null && Object.hasOwn(QUALITY_PRESETS, q)) quality = q as ArenaQuality;
    voice = localStorage.getItem(VOICE_KEY) || 'all';
  } catch { /* nincs tárhely */ }
  return { quality, voice, sound: soundEnabled(), bindings: loadBindings() };
}

export const saveArenaQuality = (q: ArenaQuality): void => write(QUALITY_KEY, q);
export const saveArenaVoice = (v: string): void => write(VOICE_KEY, v);
export const saveArenaSound = (on: boolean): void => write(SOUND_KEY, on ? 'on' : 'off');

/** Rebinds one action to a KeyboardEvent.code and stores the whole map, like SettingsPanel. */
export function saveArenaBinding(current: KeyBindings, action: ArenaAction, code: string): KeyBindings {
  const next = { ...DEFAULT_BINDINGS, ...current, [action]: code };
  write(BINDINGS_KEY, JSON.stringify(next));
  return next;
}

/** KeyboardEvent.code → short key-cap text: KeyW → W, Digit1 → 1, ShiftLeft → Shift, ControlRight → Ctrl. */
export function keyCapLabel(code: string): string {
  return code.replace(/^(Key|Digit|Numpad)(?=.)/, '').replace(/^(Shift|Control|Alt|Meta)(Left|Right)$/, '$1').replace(/^Control$/, 'Ctrl');
}

export const SWEEPERS_QUALITY_OPTIONS = SWEEPERS_QUALITIES.map((value) => ({ value, label: SWEEPERS_PRESETS[value].label }));

/** Applies a patch to the sweepers sliders (clamped by the sweepers guard) and stores it. */
export function updateSweepersAudio(current: AudioSettings, patch: Partial<AudioSettings>): AudioSettings {
  const next = parseAudioSettings({ ...current, ...patch });
  saveAudioSettings(next);
  return next;
}

// User data, not UI color: the avatar colours EditProfileModal offers (the server stores the hex).
export const PROFILE_COLORS = ['#7655F5', '#536CFF', '#28C997', '#E94B64', '#F5A623', '#00D2D3', '#FF7675', '#6C5CE7'] as const;

/** "2 perce"-style age of a timestamp. */
export function ago(ts: number, now = Date.now()): string {
  const min = Math.max(0, Math.round((now - ts) / 60000));
  if (min < 1) return 'most';
  if (min < 60) return `${min} perce`;
  const h = Math.round(min / 60);
  return h < 24 ? `${h} órája` : `${Math.round(h / 24)} napja`;
}
