// Környezeti hangok (127): kerületenként egy alapzaj (bed) és 6–14 mp-enként egy véletlen, 25–60 m-re elhelyezett esemény.
import type { BedParams, SfxId } from './SweepersAudio';

interface Bed {
  readonly filter: BiquadFilterType;
  readonly freq: number;
  readonly q: number;
  readonly noiseGain: number;
  readonly droneHz?: number;
  readonly droneGain?: number;
  readonly amHz?: number;
  readonly amDepth?: number;
}

export interface AmbientEvent {
  readonly id: SfxId;
  readonly weight?: number;
  /** Pitch shift (the MÉH clink is pitched down). */
  readonly cents?: number;
}

interface DistrictAmbient {
  readonly bed: Bed;
  readonly day: readonly AmbientEvent[];
  readonly night: readonly AmbientEvent[];
}

/** Per district index (0 MÉH, 1 Avas, 2 Újgyőri, 3 Vasgyár, 4 Búza tér, 5 Kilátó); 0 / 3 / 5 are H.4 DEFAULTs. */
export const AMBIENT: readonly DistrictAmbient[] = [
  { bed: { filter: 'lowpass', freq: 400, q: 0.7, noiseGain: 0.05 }, day: [{ id: 'sfx_metal_clink', cents: -1200 }, { id: 'amb_forklift_beep' }], night: [{ id: 'amb_dog_howl' }] },
  { bed: { filter: 'bandpass', freq: 600, q: 1.5, noiseGain: 0.06, amHz: 0.15, amDepth: 0.6 }, day: [{ id: 'amb_dog_howl' }, { id: 'amb_wind_whistle' }, { id: 'amb_kids_argue' }], night: [{ id: 'amb_dog_howl', weight: 2 }, { id: 'amb_wind_whistle' }] },
  { bed: { filter: 'bandpass', freq: 950, q: 0.35, noiseGain: 0.04, amHz: 3, amDepth: 0.5 }, day: [{ id: 'amb_accordion' }, { id: 'amb_roof_creak' }], night: [{ id: 'amb_roof_creak' }, { id: 'amb_dog_howl' }] },
  { bed: { filter: 'lowpass', freq: 300, q: 0.7, noiseGain: 0.015, droneHz: 50, droneGain: 0.02 }, day: [{ id: 'amb_steel_clang' }, { id: 'amb_wind_whistle' }], night: [{ id: 'amb_steel_clang' }] },
  { bed: { filter: 'lowpass', freq: 250, q: 0.7, noiseGain: 0.07 }, day: [{ id: 'amb_bus_idle' }, { id: 'amb_tram_squeal' }, { id: 'amb_loudspeaker_chime' }], night: [{ id: 'amb_tram_squeal' }, { id: 'amb_bus_idle' }] },
  { bed: { filter: 'highpass', freq: 3000, q: 0.7, noiseGain: 0.025, amHz: 0.2, amDepth: 0.5 }, day: [{ id: 'amb_bird_chirp' }], night: [{ id: 'amb_cricket' }] }
];

const HUM_GAIN = 0.015;
const NIGHT_GAIN = 0.7;
/** A locked or out-of-world spot: the nearest district's bed at −6 dB. */
const QUIET_GAIN = 0.5;
/** Drizzle: the rain layer at the bed level +4 dB. */
const RAIN_DB = 4;
const SMOG_LOWPASS = 1200;
const OPEN_LOWPASS = 20000;

export interface AmbientConditions {
  readonly night: boolean;
  readonly drizzle: boolean;
  readonly smog: boolean;
  /** Locked or outside the world. */
  readonly quiet: boolean;
}

/** The bed parameters of `district` under these conditions. */
export function bedFor(district: number, c: AmbientConditions): BedParams {
  const bed = (AMBIENT[district] ?? AMBIENT[0])?.bed ?? { filter: 'lowpass', freq: 400, q: 0.7, noiseGain: 0.05 };
  const k = (c.night ? NIGHT_GAIN : 1) * (c.quiet ? QUIET_GAIN : 1);
  const noiseGain = bed.noiseGain * k;
  return {
    filter: bed.filter,
    freq: bed.freq,
    q: bed.q,
    noiseGain,
    droneHz: bed.droneHz ?? 50,
    droneGain: (bed.droneGain ?? 0) * k,
    amHz: bed.amHz ?? 0,
    amDepth: bed.amDepth ?? 0,
    humGain: HUM_GAIN * (c.night ? 0.5 : 1) * (c.quiet ? QUIET_GAIN : 1),
    rainGain: c.drizzle ? Math.max(noiseGain, 0.02 * k) * 10 ** (RAIN_DB / 20) : 0,
    lowpass: c.smog ? SMOG_LOWPASS : OPEN_LOWPASS
  };
}

/** H.4 DEFAULT gap between events; at most 2 at once. */
export const EVENT_GAP_MS: readonly [number, number] = [6000, 14_000];
export const MAX_AMBIENT_EVENTS = 2;
export const EVENT_RING_M: readonly [number, number] = [25, 60];

/** One weighted pick from the district's day / night list. */
export function pickEvent(district: number, night: boolean, rnd: () => number): AmbientEvent | null {
  const list = (AMBIENT[district] ?? AMBIENT[0])?.[night ? 'night' : 'day'] ?? [];
  const total = list.reduce((s, e) => s + (e.weight ?? 1), 0);
  let r = rnd() * total;
  for (const e of list) {
    r -= e.weight ?? 1;
    if (r < 0) return e;
  }
  return list[list.length - 1] ?? null;
}

export interface PlacedEvent {
  readonly event: AmbientEvent;
  readonly x: number;
  readonly z: number;
}

/** The event timer: every 6–14 s one event 25–60 m from the listener; drizzle halves the day events. */
export class AmbientDirector {
  #next: number | null = null;
  readonly #rnd: () => number;

  constructor(rnd: () => number = Math.random) {
    this.#rnd = rnd;
  }

  update(now: number, district: number, night: boolean, drizzle: boolean, lx: number, lz: number, live: number): PlacedEvent | null {
    const rnd = this.#rnd;
    const gap = (): number => EVENT_GAP_MS[0] + rnd() * (EVENT_GAP_MS[1] - EVENT_GAP_MS[0]);
    if (this.#next === null) this.#next = now + gap();
    if (now < this.#next) return null;
    this.#next = now + gap();
    if (live >= MAX_AMBIENT_EVENTS) return null;
    if (drizzle && !night && rnd() < 0.5) return null;
    const event = pickEvent(district, night, rnd);
    if (!event) return null;
    const a = rnd() * Math.PI * 2;
    const d = EVENT_RING_M[0] + rnd() * (EVENT_RING_M[1] - EVENT_RING_M[0]);
    return { event, x: lx + Math.cos(a) * d, z: lz + Math.sin(a) * d };
  }
}
