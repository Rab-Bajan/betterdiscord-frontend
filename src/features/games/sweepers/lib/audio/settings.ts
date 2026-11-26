// Hangbeállítások (134): hét csúszka 0..100 és a némítás, egy localStorage kulcsban; hibás adat = alapértékek.
import { isRecord } from '../../../../../shared/lib/guards';

export const AUDIO_SETTINGS_KEY = 'sweepers.audio.v1';

export const VOLUME_KEYS = ['master', 'sfx', 'footsteps', 'engines', 'ambient', 'voice', 'music'] as const;
export type VolumeKey = (typeof VOLUME_KEYS)[number];

export type AudioSettings = Readonly<Record<VolumeKey, number>> & { readonly muted: boolean };

/** H.5 DEFAULT. */
export const DEFAULT_AUDIO_SETTINGS: AudioSettings = { master: 80, sfx: 100, footsteps: 100, engines: 100, ambient: 100, voice: 100, music: 60, muted: false };

/** The panel's slider labels. */
export const VOLUME_LABELS: Readonly<Record<VolumeKey, string>> = {
  master: 'Fő hangerő',
  sfx: 'Effektek',
  footsteps: 'Léptek',
  engines: 'Járműmotorok',
  ambient: 'Környezet',
  voice: 'Szinkronhang',
  music: 'Zene'
};

/** Perceptual curve: slider 0..100 → gain 0..1. */
export const volumeGain = (value: number): number => (value / 100) ** 2;

/** Guard: each field clamped to an int 0..100; a missing or bad field falls back to its default. */
export function parseAudioSettings(value: unknown): AudioSettings {
  if (!isRecord(value)) return DEFAULT_AUDIO_SETTINGS;
  const out: Record<VolumeKey, number> = { ...DEFAULT_AUDIO_SETTINGS };
  for (const key of VOLUME_KEYS) {
    const v = value[key];
    if (typeof v === 'number' && Number.isFinite(v)) out[key] = Math.round(Math.min(100, Math.max(0, v)));
  }
  return { ...out, muted: typeof value.muted === 'boolean' ? value.muted : DEFAULT_AUDIO_SETTINGS.muted };
}

export function loadAudioSettings(): AudioSettings {
  try {
    const raw = window.localStorage.getItem(AUDIO_SETTINGS_KEY);
    return raw === null ? DEFAULT_AUDIO_SETTINGS : parseAudioSettings(JSON.parse(raw));
  } catch {
    return DEFAULT_AUDIO_SETTINGS; // storage blocked or a broken blob
  }
}

export function saveAudioSettings(settings: AudioSettings): void {
  try {
    window.localStorage.setItem(AUDIO_SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // storage unavailable: the settings live for this session only
  }
}
