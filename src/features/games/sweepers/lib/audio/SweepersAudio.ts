// Játékhangok Web Audio szintézissel (H): térhatású PannerNode-ok, buszok és lehalkítás, a hívásbeállításokban
// választott kimeneti eszközre irányítva. Nincs hangfájl: minden hang lejátszáskor szintetizálódik.
import { DEFAULT_AUDIO_SETTINGS, volumeGain, type AudioSettings } from './settings';
import { RadioSynth, overdriveCurve } from './radio';

/** AudioContext.setSinkId (Chrome 110+) is not in lib.dom yet. */
interface SinkSelectable {
  setSinkId(sinkId: string): Promise<void>;
}

export function supportsSinkSelection(ctx: object): ctx is SinkSelectable {
  return 'setSinkId' in ctx && typeof ctx.setSinkId === 'function';
}

/** Routes `ctx` to `deviceId` ('default' = system default). No-op where unsupported; never throws. */
export async function applyOutputDevice(ctx: object, deviceId: string): Promise<boolean> {
  if (!supportsSinkSelection(ctx)) return false;
  try {
    await ctx.setSinkId(deviceId === 'default' ? '' : deviceId);
    return true;
  } catch {
    return false;
  }
}

const MASTER_VOLUME = 0.6;

/** Sound ids: the spec's file names without `.mp3` plus lead additions; new ids are only appended. */
export const SFX_IDS = [
  'sfx_broom_scratch_asphalt',
  'sfx_broom_gravel',
  'sfx_vacuum_hum_loop',
  'sfx_vacuum_slurp',
  'sfx_leaf_blower_2t',
  'sfx_can_crunch',
  'sfx_metal_clink',
  'sfx_copper_heavy_thud',
  'sfx_can_rattle',
  'sfx_acid_sizzle',
  'sfx_detector_click',
  // Phase D (D.7): spec ids, then lead additions
  'sfx_bag_tie',
  'sfx_conveyor_rollers_loop',
  'sfx_buzzer_alarm',
  'sfx_bag_throw',
  'sfx_bag_burst',
  'sfx_build_place',
  'sfx_build_delete',
  'sfx_crane_motor',
  'sfx_packager_cycle',
  // Phase E (E.7)
  'sfx_scale_ding',
  'sfx_printer_chatter',
  'sfx_generator_sputter',
  'sfx_power_down',
  'sfx_baler_crunch',
  'sfx_stripper_whirr',
  'sfx_coin_drop',
  'sfx_car_arrive',
  // Phase F (F.7): the engine ids are the start burst; the running engine is `setEngine`
  'sfx_simson_2t',
  'sfx_lada_engine',
  'sfx_ifa_diesel',
  'sfx_ifa_horn',
  'sfx_hydraulic_tip',
  'sfx_curb_thud',
  'sfx_tire_pop',
  'sfx_fuel_pour',
  'sfx_engine_stall',
  'sfx_brush_whirr',
  // Phase G (G.7)
  'sfx_robot_beep',
  'sfx_robot_distress',
  'sfx_dock_suction',
  'sfx_robot_motor',
  // Phase H (H.2): spec ids, then the lead's reverse beeper
  'sfx_digital_scale_beep',
  'sfx_cash_drawer_chime',
  'sfx_simson_kick',
  'sfx_backfire',
  'sfx_air_brake',
  'sfx_reverse_beeper',
  // H.4 ambient events
  'amb_dog_howl',
  'amb_wind_whistle',
  'amb_kids_argue',
  'amb_accordion',
  'amb_roof_creak',
  'amb_bus_idle',
  'amb_tram_squeal',
  'amb_loudspeaker_chime',
  'amb_forklift_beep',
  'amb_steel_clang',
  'amb_bird_chirp',
  'amb_cricket',
  // H.7 footsteps, H.8 radio
  'step_asphalt',
  'step_metal',
  'step_mud',
  'step_plastic',
  'radio_static',
  // Phase I (141): the district fanfare and the firework burst
  'sfx_district_fanfare',
  'sfx_firework_pop'
] as const;
export type SfxId = (typeof SFX_IDS)[number];

/** One synthesised layer: filtered noise or an oscillator, with an attack/decay envelope. */
interface SfxLayer {
  readonly src: 'noise' | OscillatorType;
  readonly freq?: number;
  readonly freqEnd?: number;
  readonly filter?: { readonly type: BiquadFilterType; readonly freq: number; readonly freqEnd?: number; readonly q?: number };
  readonly gain: number;
  readonly attack: number;
  readonly decay: number;
  readonly delay?: number;
  /** Tremolo rate (Hz): the 2-stroke putter, scratch strokes. */
  readonly tremolo?: number;
}

const SFX: Readonly<Record<SfxId, readonly SfxLayer[]>> = {
  sfx_broom_scratch_asphalt: [{ src: 'noise', filter: { type: 'bandpass', freq: 2600, freqEnd: 1800, q: 1.2 }, gain: 0.28, attack: 0.03, decay: 0.32, tremolo: 22 }],
  sfx_broom_gravel: [
    { src: 'noise', filter: { type: 'lowpass', freq: 1100, q: 0.8 }, gain: 0.3, attack: 0.02, decay: 0.34, tremolo: 31 },
    { src: 'noise', filter: { type: 'highpass', freq: 3500 }, gain: 0.08, attack: 0.005, decay: 0.08, delay: 0.12 }
  ],
  sfx_vacuum_hum_loop: [
    { src: 'sawtooth', freq: 118, gain: 0.07, attack: 0.04, decay: 0.3 },
    { src: 'noise', filter: { type: 'lowpass', freq: 700 }, gain: 0.1, attack: 0.04, decay: 0.3 }
  ],
  sfx_vacuum_slurp: [{ src: 'noise', filter: { type: 'bandpass', freq: 400, freqEnd: 2400, q: 3 }, gain: 0.3, attack: 0.01, decay: 0.24 }],
  sfx_leaf_blower_2t: [
    { src: 'sawtooth', freq: 78, freqEnd: 84, gain: 0.12, attack: 0.02, decay: 0.3, tremolo: 38 },
    { src: 'noise', filter: { type: 'highpass', freq: 1500 }, gain: 0.12, attack: 0.03, decay: 0.3 }
  ],
  sfx_can_crunch: [
    { src: 'noise', filter: { type: 'highpass', freq: 2800 }, gain: 0.35, attack: 0.002, decay: 0.06 },
    { src: 'noise', filter: { type: 'bandpass', freq: 1800, q: 2 }, gain: 0.25, attack: 0.002, decay: 0.08, delay: 0.05 }
  ],
  sfx_metal_clink: [
    { src: 'sine', freq: 2350, gain: 0.16, attack: 0.002, decay: 0.3 },
    { src: 'sine', freq: 3720, gain: 0.07, attack: 0.002, decay: 0.18 }
  ],
  sfx_copper_heavy_thud: [
    { src: 'sine', freq: 95, freqEnd: 48, gain: 0.4, attack: 0.004, decay: 0.32 },
    { src: 'noise', filter: { type: 'lowpass', freq: 500 }, gain: 0.18, attack: 0.002, decay: 0.12 }
  ],
  sfx_can_rattle: [0, 0.11, 0.2, 0.33, 0.47, 0.62].map((delay, i) => ({ src: 'triangle' as const, freq: 2900 - i * 180, gain: 0.12 - i * 0.012, attack: 0.002, decay: 0.07, delay })),
  sfx_acid_sizzle: [{ src: 'noise', filter: { type: 'highpass', freq: 4200 }, gain: 0.22, attack: 0.05, decay: 0.8, tremolo: 47 }],
  sfx_detector_click: [{ src: 'square', freq: 1850, gain: 0.08, attack: 0.001, decay: 0.018 }],
  sfx_bag_tie: [
    { src: 'noise', filter: { type: 'bandpass', freq: 900, freqEnd: 1500, q: 1.5 }, gain: 0.22, attack: 0.02, decay: 0.25 },
    { src: 'noise', filter: { type: 'bandpass', freq: 1700, q: 2 }, gain: 0.18, attack: 0.01, decay: 0.12, delay: 0.3 }
  ],
  sfx_conveyor_rollers_loop: [{ src: 'sawtooth', freq: 55, gain: 0.05, attack: 0.1, decay: 0.6, tremolo: 18 }, { src: 'noise', filter: { type: 'lowpass', freq: 400 }, gain: 0.05, attack: 0.1, decay: 0.6 }],
  sfx_buzzer_alarm: [{ src: 'square', freq: 440, gain: 0.12, attack: 0.01, decay: 0.45, tremolo: 8 }],
  sfx_bag_throw: [{ src: 'noise', filter: { type: 'bandpass', freq: 600, freqEnd: 1800, q: 1 }, gain: 0.2, attack: 0.02, decay: 0.3 }],
  sfx_bag_burst: [
    { src: 'noise', filter: { type: 'highpass', freq: 1200 }, gain: 0.4, attack: 0.002, decay: 0.15 },
    { src: 'noise', filter: { type: 'lowpass', freq: 600 }, gain: 0.3, attack: 0.01, decay: 0.4, delay: 0.05 }
  ],
  sfx_build_place: [{ src: 'sine', freq: 180, freqEnd: 90, gain: 0.35, attack: 0.003, decay: 0.25 }, { src: 'noise', filter: { type: 'lowpass', freq: 900 }, gain: 0.15, attack: 0.002, decay: 0.1 }],
  sfx_build_delete: [{ src: 'square', freq: 320, freqEnd: 120, gain: 0.12, attack: 0.005, decay: 0.3 }, { src: 'noise', filter: { type: 'bandpass', freq: 1400, q: 1 }, gain: 0.15, attack: 0.005, decay: 0.2 }],
  sfx_crane_motor: [{ src: 'sawtooth', freq: 70, freqEnd: 90, gain: 0.1, attack: 0.15, decay: 1.2, tremolo: 24 }],
  sfx_packager_cycle: [
    { src: 'noise', filter: { type: 'bandpass', freq: 500, q: 2 }, gain: 0.2, attack: 0.02, decay: 0.3 },
    { src: 'sine', freq: 140, gain: 0.2, attack: 0.005, decay: 0.2, delay: 0.35 }
  ],
  // spec 125: a brass gong (220 Hz with partials 2.76× / 5.4×, 2.5 s)
  sfx_scale_ding: [
    { src: 'sine', freq: 220, gain: 0.28, attack: 0.003, decay: 2.5 },
    { src: 'sine', freq: 220 * 2.76, gain: 0.1, attack: 0.003, decay: 1.4 },
    { src: 'sine', freq: 220 * 5.4, gain: 0.05, attack: 0.003, decay: 0.8 }
  ],
  sfx_printer_chatter: [{ src: 'square', freq: 90, gain: 0.06, attack: 0.01, decay: 1.4, tremolo: 32 }, { src: 'noise', filter: { type: 'bandpass', freq: 3000, q: 2 }, gain: 0.08, attack: 0.01, decay: 1.4, tremolo: 16 }],
  sfx_generator_sputter: [0, 0.18, 0.31, 0.55].map((delay, i) => ({ src: 'sawtooth' as const, freq: 60 - i * 6, gain: 0.14, attack: 0.01, decay: 0.12, delay })),
  sfx_power_down: [{ src: 'sawtooth', freq: 220, freqEnd: 30, gain: 0.18, attack: 0.01, decay: 1.6 }],
  // spec 124: the press groans low (1.2 s), then the hydraulic relief hiss
  sfx_baler_crunch: [
    { src: 'sawtooth', freq: 55, freqEnd: 40, filter: { type: 'lowpass', freq: 400 }, gain: 0.16, attack: 0.08, decay: 1.12, tremolo: 6 },
    { src: 'noise', filter: { type: 'lowpass', freq: 700 }, gain: 0.25, attack: 0.01, decay: 0.5 },
    { src: 'noise', filter: { type: 'highpass', freq: 5000 }, gain: 0.12, attack: 0.1, decay: 0.9, delay: 1.2 }
  ],
  // spec 124: a high blade tearing PVC
  sfx_stripper_whirr: [
    { src: 'sawtooth', freq: 900, freqEnd: 1400, gain: 0.05, attack: 0.08, decay: 1.2, tremolo: 40 },
    { src: 'noise', filter: { type: 'bandpass', freq: 2400, q: 2 }, gain: 0.08, attack: 0.05, decay: 1.2 }
  ],
  sfx_coin_drop: [0, 0.09, 0.16].map((delay, i) => ({ src: 'triangle' as const, freq: 3200 + i * 400, gain: 0.12, attack: 0.001, decay: 0.12, delay })),
  sfx_car_arrive: [{ src: 'sawtooth', freq: 45, freqEnd: 70, gain: 0.12, attack: 0.6, decay: 2.5, tremolo: 12 }],
  sfx_simson_2t: [{ src: 'square', freq: 90, freqEnd: 140, gain: 0.1, attack: 0.02, decay: 0.7, tremolo: 28 }],
  // the grinding starter, then the coughing start (126)
  sfx_lada_engine: [{ src: 'square', freq: 140, freqEnd: 165, gain: 0.05, attack: 0.02, decay: 0.55, tremolo: 22 }, { src: 'sawtooth', freq: 60, freqEnd: 95, gain: 0.12, attack: 0.05, decay: 0.9, tremolo: 14, delay: 0.5 }],
  sfx_ifa_diesel: [{ src: 'sawtooth', freq: 38, freqEnd: 55, gain: 0.16, attack: 0.08, decay: 1.2, tremolo: 18 }, { src: 'noise', filter: { type: 'lowpass', freq: 300 }, gain: 0.08, attack: 0.08, decay: 1.2 }],
  // dual-tone air horn
  sfx_ifa_horn: [{ src: 'sawtooth', freq: 311, gain: 0.14, attack: 0.02, decay: 0.9 }, { src: 'sawtooth', freq: 392, gain: 0.12, attack: 0.02, decay: 0.9 }],
  sfx_hydraulic_tip: [{ src: 'sawtooth', freq: 110, freqEnd: 160, gain: 0.08, attack: 0.2, decay: 2.6, tremolo: 9 }, { src: 'noise', filter: { type: 'bandpass', freq: 900, q: 2 }, gain: 0.05, attack: 0.2, decay: 2.6 }],
  sfx_curb_thud: [{ src: 'sine', freq: 95, freqEnd: 40, gain: 0.4, attack: 0.002, decay: 0.25 }, { src: 'noise', filter: { type: 'lowpass', freq: 600 }, gain: 0.2, attack: 0.002, decay: 0.12 }],
  sfx_tire_pop: [{ src: 'noise', filter: { type: 'highpass', freq: 1500 }, gain: 0.4, attack: 0.001, decay: 0.08 }, { src: 'noise', filter: { type: 'bandpass', freq: 500, q: 0.7 }, gain: 0.15, attack: 0.05, decay: 1.2, delay: 0.05 }],
  sfx_fuel_pour: [{ src: 'noise', filter: { type: 'bandpass', freq: 700, freqEnd: 1100, q: 3 }, gain: 0.14, attack: 0.1, decay: 1.6, tremolo: 11 }],
  sfx_engine_stall: [0, 0.2, 0.45].map((delay, i) => ({ src: 'sawtooth' as const, freq: 70 - i * 15, freqEnd: 40 - i * 8, gain: 0.14 - i * 0.03, attack: 0.01, decay: 0.18, delay })),
  sfx_brush_whirr: [{ src: 'noise', filter: { type: 'bandpass', freq: 1800, q: 1.5 }, gain: 0.09, attack: 0.05, decay: 1.1, tremolo: 30 }],
  sfx_robot_beep: [{ src: 'square', freq: 1400, gain: 0.08, attack: 0.002, decay: 0.09 }, { src: 'square', freq: 1400, gain: 0.08, attack: 0.002, decay: 0.09, delay: 0.16 }],
  sfx_robot_distress: [0, 0.22, 0.44].map((delay, i) => ({ src: 'sine' as const, freq: [988, 784, 659][i] ?? 659, gain: 0.14, attack: 0.005, decay: 0.2, delay })),
  sfx_dock_suction: [{ src: 'noise', filter: { type: 'bandpass', freq: 300, freqEnd: 1600, q: 2 }, gain: 0.22, attack: 0.15, decay: 2.6 }],
  sfx_robot_motor: [{ src: 'sawtooth', freq: 140, freqEnd: 150, gain: 0.04, attack: 0.08, decay: 0.85, tremolo: 20 }],
  // the beep 700 ms after the gong (125)
  sfx_digital_scale_beep: [0.7, 0.85].map((delay) => ({ src: 'square' as const, freq: 2600, gain: 0.07, attack: 0.002, decay: 0.08, delay })),
  sfx_cash_drawer_chime: [
    { src: 'noise', filter: { type: 'bandpass', freq: 3200, q: 2 }, gain: 0.14, attack: 0.004, decay: 0.22, tremolo: 40 },
    { src: 'sine', freq: 2093, gain: 0.18, attack: 0.002, decay: 0.9, delay: 0.18 },
    { src: 'sine', freq: 2637, gain: 0.1, attack: 0.002, decay: 0.7, delay: 0.22 }
  ],
  sfx_simson_kick: [0, 0.09, 0.18, 0.27].map((delay) => ({ src: 'noise' as const, filter: { type: 'bandpass' as const, freq: 900, q: 1.2 }, gain: 0.22, attack: 0.004, decay: 0.07, delay })),
  sfx_backfire: [{ src: 'noise', filter: { type: 'lowpass', freq: 1400 }, gain: 0.5, attack: 0.001, decay: 0.14 }, { src: 'sine', freq: 75, freqEnd: 40, gain: 0.4, attack: 0.001, decay: 0.2 }],
  sfx_air_brake: [{ src: 'noise', filter: { type: 'bandpass', freq: 3200, freqEnd: 1600, q: 0.8 }, gain: 0.25, attack: 0.01, decay: 0.9 }],
  sfx_reverse_beeper: [{ src: 'sine', freq: 1000, gain: 0.12, attack: 0.005, decay: 0.4 }],
  amb_dog_howl: [{ src: 'sine', freq: 480, freqEnd: 700, gain: 0.07, attack: 0.35, decay: 1.4, tremolo: 5 }, { src: 'sine', freq: 960, freqEnd: 1400, gain: 0.02, attack: 0.35, decay: 1.2 }],
  amb_wind_whistle: [{ src: 'noise', filter: { type: 'bandpass', freq: 1200, freqEnd: 1800, q: 12 }, gain: 0.12, attack: 0.6, decay: 1.8 }],
  // formant-modulated noise babble, no words (H.10)
  amb_kids_argue: [
    { src: 'noise', filter: { type: 'bandpass', freq: 900, freqEnd: 1300, q: 4 }, gain: 0.08, attack: 0.05, decay: 1.1, tremolo: 7 },
    { src: 'noise', filter: { type: 'bandpass', freq: 1900, freqEnd: 1500, q: 5 }, gain: 0.06, attack: 0.05, decay: 0.9, tremolo: 11, delay: 0.35 }
  ],
  amb_accordion: [440, 523.25, 659.26, 587.33, 523.25].map((freq, i) => ({ src: 'square' as const, freq, filter: { type: 'lowpass' as const, freq: 1800 }, gain: 0.04, attack: 0.03, decay: 0.3, delay: i * 0.32, tremolo: 6 })),
  amb_roof_creak: [{ src: 'sawtooth', freq: 180, freqEnd: 120, filter: { type: 'bandpass', freq: 600, q: 6 }, gain: 0.07, attack: 0.2, decay: 0.8, tremolo: 15 }],
  amb_bus_idle: [{ src: 'sawtooth', freq: 32, filter: { type: 'lowpass', freq: 300 }, gain: 0.12, attack: 0.4, decay: 2.5, tremolo: 9 }, { src: 'noise', filter: { type: 'lowpass', freq: 250 }, gain: 0.06, attack: 0.4, decay: 2.5 }],
  amb_tram_squeal: [{ src: 'sine', freq: 2800, freqEnd: 3300, gain: 0.05, attack: 0.2, decay: 1.6, tremolo: 13 }, { src: 'sine', freq: 4100, gain: 0.02, attack: 0.3, decay: 1.2 }],
  amb_loudspeaker_chime: [784, 659.26, 523.25].map((freq, i) => ({ src: 'sine' as const, freq, gain: 0.1, attack: 0.005, decay: 1, delay: i * 0.45 })),
  amb_forklift_beep: [0, 0.5, 1].map((delay) => ({ src: 'sine' as const, freq: 2000, gain: 0.06, attack: 0.005, decay: 0.25, delay })),
  amb_steel_clang: [{ src: 'sine', freq: 340, gain: 0.15, attack: 0.002, decay: 1.5 }, { src: 'sine', freq: 938, gain: 0.07, attack: 0.002, decay: 0.9 }, { src: 'noise', filter: { type: 'highpass', freq: 2000 }, gain: 0.1, attack: 0.001, decay: 0.08 }],
  amb_bird_chirp: [0, 0.15, 0.3].map((delay) => ({ src: 'sine' as const, freq: 3200, freqEnd: 4200, gain: 0.05, attack: 0.005, decay: 0.08, delay })),
  amb_cricket: [0, 0.06, 0.12, 0.4, 0.46, 0.52].map((delay) => ({ src: 'sine' as const, freq: 4500, gain: 0.03, attack: 0.002, decay: 0.03, delay })),
  // the C/A crunch moved here; metal clank, mud splash, plastic rustle (135)
  step_asphalt: [{ src: 'noise', filter: { type: 'bandpass', freq: 1300, q: 0.9 }, gain: 0.22, attack: 0.002, decay: 0.12 }],
  step_metal: [{ src: 'sine', freq: 420, gain: 0.12, attack: 0.002, decay: 0.15 }, { src: 'sine', freq: 1130, gain: 0.05, attack: 0.002, decay: 0.1 }, { src: 'noise', filter: { type: 'bandpass', freq: 2500, q: 2 }, gain: 0.08, attack: 0.002, decay: 0.04 }],
  step_mud: [{ src: 'noise', filter: { type: 'lowpass', freq: 800, freqEnd: 300 }, gain: 0.25, attack: 0.005, decay: 0.18 }, { src: 'noise', filter: { type: 'bandpass', freq: 1500, q: 1.5 }, gain: 0.08, attack: 0.01, decay: 0.1, delay: 0.03 }],
  step_plastic: [{ src: 'noise', filter: { type: 'highpass', freq: 3000 }, gain: 0.14, attack: 0.01, decay: 0.15, tremolo: 35 }],
  radio_static: [{ src: 'noise', filter: { type: 'bandpass', freq: 2000, q: 0.7 }, gain: 0.15, attack: 0.01, decay: 0.6, tremolo: 23 }],
  // synthesised brass (I.7): detuned saw pairs through a low-pass, a 2.5 s C-major motif C4 E4 G4 – C5
  sfx_district_fanfare: ([[261.63, 0, 0.3], [329.63, 0.3, 0.3], [392, 0.6, 0.3], [523.25, 0.95, 1.5]] as const).flatMap(([freq, delay, decay]) =>
    [1, 1.006].map((detune) => ({ src: 'sawtooth' as const, freq: freq * detune, filter: { type: 'lowpass' as const, freq: 1800, q: 0.7 }, gain: 0.07, attack: 0.04, decay, delay }))),
  sfx_firework_pop: [
    { src: 'noise', filter: { type: 'lowpass', freq: 1800 }, gain: 0.45, attack: 0.001, decay: 0.25 },
    { src: 'sine', freq: 90, freqEnd: 45, gain: 0.3, attack: 0.001, decay: 0.3 },
    { src: 'noise', filter: { type: 'highpass', freq: 4500 }, gain: 0.08, attack: 0.05, decay: 0.9, tremolo: 25, delay: 0.1 }
  ]
};

/** Running engine per vehicle family (F.7): oscillator type, idle / top pitch (Hz), level. */
export const ENGINES = {
  simson: { osc: 'square', idleHz: 55, topHz: 190, gain: 0.05 },
  lada: { osc: 'sawtooth', idleHz: 38, topHz: 120, gain: 0.06 },
  ifa: { osc: 'sawtooth', idleHz: 28, topHz: 85, gain: 0.08 }
} as const satisfies Readonly<Record<string, { readonly osc: OscillatorType; readonly idleHz: number; readonly topHz: number; readonly gain: number }>>;
export type EngineKind = keyof typeof ENGINES;

/** Mixer buses (H.5); `voice` is not a node (speechSynthesis has no Web Audio route). */
export const BUSES = ['sfx', 'footsteps', 'engines', 'ambient', 'music'] as const;
export type Bus = (typeof BUSES)[number];
/** The buses the duck (131) lowers: ambient + engines, and the radio so the news is audible. */
const DUCKED: ReadonlySet<Bus> = new Set(['engines', 'ambient', 'music']);

const BUS: Partial<Record<SfxId, Bus>> = {
  sfx_simson_2t: 'engines',
  sfx_lada_engine: 'engines',
  sfx_ifa_diesel: 'engines',
  sfx_simson_kick: 'engines',
  amb_dog_howl: 'ambient',
  amb_wind_whistle: 'ambient',
  amb_kids_argue: 'ambient',
  amb_accordion: 'ambient',
  amb_roof_creak: 'ambient',
  amb_bus_idle: 'ambient',
  amb_tram_squeal: 'ambient',
  amb_loudspeaker_chime: 'ambient',
  amb_forklift_beep: 'ambient',
  amb_steel_clang: 'ambient',
  amb_bird_chirp: 'ambient',
  amb_cricket: 'ambient',
  step_asphalt: 'footsteps',
  step_metal: 'footsteps',
  step_mud: 'footsteps',
  step_plastic: 'footsteps',
  radio_static: 'music'
};
export const busOf = (id: SfxId): Bus => BUS[id] ?? 'sfx';
export const sfxLayers = (id: SfxId): readonly SfxLayer[] => SFX[id];

/** H.2: every spec file name (122–126) → its synthesised id, or the engine loop that plays it. */
export const SPEC_SFX: Readonly<Record<string, SfxId | `engine:${EngineKind}`>> = {
  sfx_broom_scratch_asphalt: 'sfx_broom_scratch_asphalt',
  sfx_broom_gravel: 'sfx_broom_gravel',
  sfx_vacuum_hum_loop: 'sfx_vacuum_hum_loop',
  sfx_vacuum_slurp: 'sfx_vacuum_slurp',
  sfx_leaf_blower_2t: 'sfx_leaf_blower_2t',
  sfx_can_crunch: 'sfx_can_crunch',
  sfx_metal_clink: 'sfx_metal_clink',
  sfx_copper_heavy_thud: 'sfx_copper_heavy_thud',
  sfx_bag_tie: 'sfx_bag_tie',
  sfx_conveyor_rollers_loop: 'sfx_conveyor_rollers_loop',
  sfx_hydraulic_press_groan: 'sfx_baler_crunch',
  sfx_hydraulic_release: 'sfx_baler_crunch',
  sfx_cable_stripper_whine: 'sfx_stripper_whirr',
  sfx_weighbridge_bell: 'sfx_scale_ding',
  sfx_digital_scale_beep: 'sfx_digital_scale_beep',
  sfx_cash_drawer_chime: 'sfx_cash_drawer_chime',
  sfx_simson_kick: 'sfx_simson_kick',
  sfx_simson_idle: 'engine:simson',
  sfx_backfire: 'sfx_backfire',
  sfx_air_brake: 'sfx_air_brake'
};

/** Spec 121 panner values. */
export const PANNER = { panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 2, maxDistance: 150, rolloffFactor: 1.2 } as const;
/** H.6 DEFAULTs: live one-shots, cull distance, same-id retrigger gap. */
export const MAX_VOICES = 24;
export const CULL_M = 80;
export const RETRIGGER_MS = 30;
/** H.3 DEFAULTs: remote engine loops, Doppler clamp. */
export const REMOTE_ENGINES = 3;
export const REMOTE_ENGINE_M = 60;
const SPEED_OF_SOUND = 343;
const DOPPLER_MAX_CENTS = 300;
/** −8 dB over 100 ms (131); scale alerts hold it 2.5 s. */
export const DUCK_GAIN = 0.398;
const DUCK_S = 0.1;
export const ALERT_DUCK_MS = 2500;
const RAMP_TC = 0.05;
const BED_TC = 0.5; // ≈ 2 s to settle

/** Detune (cents) for a radial velocity (m/s, positive = approaching), clamped to ±300. */
export function dopplerCents(vRad: number): number {
  const cents = 1200 * Math.log2(SPEED_OF_SOUND / (SPEED_OF_SOUND - Math.min(vRad, SPEED_OF_SOUND / 2)));
  return Math.max(-DOPPLER_MAX_CENTS, Math.min(DOPPLER_MAX_CENTS, cents));
}

/** One remote vehicle whose engine could run (H.3). */
export interface RemoteEngine {
  readonly id: number;
  readonly kind: EngineKind;
  readonly speed01: number;
  readonly x: number;
  readonly z: number;
}

/** The engines that run: the 3 nearest within 60 m of the listener. */
export function pickRemoteEngines<T extends { readonly x: number; readonly z: number }>(rows: readonly T[], lx: number, lz: number): T[] {
  return rows
    .map((r) => ({ r, d: Math.hypot(r.x - lx, r.z - lz) }))
    .filter((e) => e.d <= REMOTE_ENGINE_M)
    .sort((a, b) => a.d - b.d)
    .slice(0, REMOTE_ENGINES)
    .map((e) => e.r);
}

/** Where a sound plays; y defaults to the ground + 1 m. */
export interface SoundAt {
  readonly x: number;
  readonly z: number;
  readonly y?: number;
}

export interface PlayOptions {
  /** Overrides the id's bus (an `sfx_*` sound used as an ambient event). */
  readonly bus?: Bus;
  readonly gain?: number;
  /** Pitch shift in cents (oscillator frequency and noise playback rate). */
  readonly cents?: number;
}

/** Ambient bed parameters (H.4), see `ambient.ts`. */
export interface BedParams {
  readonly filter: BiquadFilterType;
  readonly freq: number;
  readonly q: number;
  readonly noiseGain: number;
  readonly droneHz: number;
  readonly droneGain: number;
  readonly amHz: number;
  readonly amDepth: number;
  readonly humGain: number;
  readonly rainGain: number;
  /** The whole ambient bus lowpass (smog 1 200 Hz). */
  readonly lowpass: number;
}

interface Live {
  readonly d: number | null;
  readonly bus: Bus;
  readonly stop: () => void;
}

interface Loop {
  readonly kind: EngineKind;
  readonly osc: OscillatorNode;
  readonly gain: GainNode;
  readonly panner: PannerNode | null;
}

interface Bed {
  readonly noise: AudioBufferSourceNode;
  readonly filter: BiquadFilterNode;
  readonly am: GainNode;
  readonly lfo: OscillatorNode;
  readonly depth: GainNode;
  readonly noiseGain: GainNode;
  readonly drone: OscillatorNode;
  readonly droneGain: GainNode;
  readonly hum: OscillatorNode;
  readonly humGain: GainNode;
  readonly rain: AudioBufferSourceNode;
  readonly rainFilter: BiquadFilterNode;
  readonly rainGain: GainNode;
}

const posParam = (p: AudioParam | undefined, v: number, t: number): boolean => {
  if (!p) return false;
  p.setValueAtTime(v, t);
  return true;
};

function placePanner(panner: PannerNode, x: number, y: number, z: number, t: number): void {
  // positionX is missing in older Firefox; setPosition is the fallback
  if (!posParam(panner.positionX, x, t)) panner.setPosition(x, y, z);
  else {
    posParam(panner.positionY, y, t);
    posParam(panner.positionZ, z, t);
  }
}

export class SweepersAudio {
  #ctx: AudioContext | null = null;
  #master: GainNode | null = null;
  #buses: Map<Bus, GainNode> = new Map();
  #duck: GainNode | null = null;
  #ambientLp: BiquadFilterNode | null = null;
  #noise: AudioBuffer | null = null;
  #deviceId = 'default';
  #deafened = false;
  #settings: AudioSettings = DEFAULT_AUDIO_SETTINGS;
  #listener = { x: 0, y: 0, z: 0 };
  #listenerPrev: { x: number; z: number } | null = null;
  readonly #now: () => number;
  readonly #lastStart = new Map<SfxId, number>();
  readonly #live: Live[] = [];
  #duckCount = 0;
  readonly #duckTimers = new Set<ReturnType<typeof setTimeout>>();
  #onVisibility: (() => void) | null = null;
  /** Every accepted sfx id (debug / tests), most recent last; bounded. */
  readonly played: SfxId[] = [];
  #engine: Loop | null = null;
  /** The engine running now (tests). */
  engineKind: EngineKind | null = null;
  readonly #remote = new Map<number, Loop & { x: number; z: number }>();
  #bed: Bed | null = null;
  #bedKey = '';
  #radio: { readonly input: GainNode; readonly nodes: readonly AudioNode[]; readonly panner: PannerNode; readonly synth: RadioSynth } | null = null;
  /** Ground height for positioned sounds without `y` (the game sets it). */
  ground: (x: number, z: number) => number = () => 0;

  constructor(now: () => number = () => performance.now()) {
    this.#now = now;
  }

  /** Creates / resumes the context and builds the buses and the noise buffer at once (133); call from a user gesture. */
  unlock(): void {
    if (typeof AudioContext === 'undefined') return;
    if (!this.#ctx) {
      const ctx = new AudioContext();
      this.#ctx = ctx;
      this.#master = ctx.createGain();
      this.#master.connect(ctx.destination);
      this.#duck = ctx.createGain();
      this.#duck.gain.value = this.#duckCount > 0 ? DUCK_GAIN : 1;
      this.#duck.connect(this.#master);
      this.#ambientLp = ctx.createBiquadFilter();
      this.#ambientLp.type = 'lowpass';
      this.#ambientLp.frequency.value = 20000;
      this.#ambientLp.connect(this.#duck);
      for (const bus of BUSES) {
        const node = ctx.createGain();
        node.connect(bus === 'ambient' ? this.#ambientLp : DUCKED.has(bus) ? this.#duck : this.#master);
        this.#buses.set(bus, node);
      }
      this.#applyGains(true);
      this.#noiseBuffer(ctx);
      void applyOutputDevice(ctx, this.#deviceId);
      if (typeof document !== 'undefined') {
        // ambient (and everything else) pauses with the hidden tab, as the game loop does
        this.#onVisibility = () => {
          if (document.hidden) ctx.suspend().catch(() => {});
          else ctx.resume().catch(() => {});
        };
        document.addEventListener('visibilitychange', this.#onVisibility);
      }
    }
    if (this.#ctx.state === 'suspended') this.#ctx.resume().catch(() => {});
  }

  setOutputDevice(deviceId: string): void {
    this.#deviceId = deviceId || 'default';
    if (this.#ctx) void applyOutputDevice(this.#ctx, this.#deviceId);
  }

  /** The voice-room deafen; OR-ed with the panel's mute. */
  setMuted(muted: boolean): void {
    this.#deafened = muted;
    this.#applyGains(false);
  }

  get settings(): AudioSettings {
    return this.#settings;
  }

  /** The panel values (H.5): applied live over 0.05 s. */
  applySettings(settings: AudioSettings): void {
    this.#settings = settings;
    this.#applyGains(false);
  }

  /** speechSynthesis volume = master × voice; 0 while muted or deafened. */
  get voiceVolume(): number {
    const s = this.#settings;
    return s.muted || this.#deafened ? 0 : volumeGain(s.master) * volumeGain(s.voice);
  }

  #applyGains(instant: boolean): void {
    const ctx = this.#ctx;
    if (!ctx || !this.#master) return;
    const s = this.#settings;
    const set = (p: AudioParam, v: number): void => {
      if (instant) p.value = v;
      else p.setTargetAtTime(v, ctx.currentTime, RAMP_TC);
    };
    set(this.#master.gain, s.muted || this.#deafened ? 0 : MASTER_VOLUME * volumeGain(s.master));
    for (const [bus, node] of this.#buses) set(node.gain, volumeGain(s[bus]));
  }

  /** A duck reason starts (131): ambient, engines and music go −8 dB over 100 ms; ref-counted. */
  beginDuck(): void {
    this.#duckCount += 1;
    if (this.#duckCount === 1) this.#rampDuck(DUCK_GAIN);
  }

  /** A duck reason ended; the level comes back over 100 ms when the last one ends. */
  endDuck(): void {
    if (this.#duckCount === 0) return;
    this.#duckCount -= 1;
    if (this.#duckCount === 0) this.#rampDuck(1);
  }

  get ducked(): boolean {
    return this.#duckCount > 0;
  }

  #rampDuck(target: number): void {
    const ctx = this.#ctx;
    const duck = this.#duck;
    if (!ctx || !duck) return;
    const t = ctx.currentTime;
    duck.gain.cancelScheduledValues(t);
    duck.gain.setValueAtTime(duck.gain.value, t);
    duck.gain.linearRampToValueAtTime(target, t + DUCK_S);
  }

  /** The camera pose (121): position, forward (−z) and up (+y) of its quaternion, once per frame. */
  setListenerPose(px: number, py: number, pz: number, fx: number, fy: number, fz: number, ux: number, uy: number, uz: number): void {
    this.#listener = { x: px, y: py, z: pz };
    const ctx = this.#ctx;
    if (!ctx) return;
    const l = ctx.listener;
    const t = ctx.currentTime;
    if (posParam(l.positionX, px, t)) {
      posParam(l.positionY, py, t);
      posParam(l.positionZ, pz, t);
      posParam(l.forwardX, fx, t);
      posParam(l.forwardY, fy, t);
      posParam(l.forwardZ, fz, t);
      posParam(l.upX, ux, t);
      posParam(l.upY, uy, t);
      posParam(l.upZ, uz, t);
    } else {
      l.setPosition(px, py, pz);
      l.setOrientation(fx, fy, fz, ux, uy, uz);
    }
  }

  get listenerX(): number {
    return this.#listener.x;
  }

  get listenerZ(): number {
    return this.#listener.z;
  }

  /** Live one-shots now (F3 `hang`). */
  get liveVoices(): number {
    return this.#live.length;
  }

  get running(): boolean {
    return this.#ctx?.state === 'running';
  }

  /** A footstep on `surface` (135): footsteps bus, ±15 % pitch, sprint ×1.3. */
  footstep(surface: 'asphalt' | 'metal' | 'mud' | 'plastic', sprint: boolean): void {
    const rate = 0.85 + Math.random() * 0.3;
    this.sfx(`step_${surface}`, undefined, { gain: sprint ? 1.3 : 1, cents: 1200 * Math.log2(rate) });
  }

  /**
   * Plays a synthesised sound; `at` positions it through a spec-121 panner. Dropped: positioned beyond
   * 80 m, the same id within 30 ms, or over the 24-voice cap when it is farther than every live one.
   */
  sfx(id: SfxId, at?: SoundAt, opts: PlayOptions = {}): boolean {
    const d = at ? Math.hypot(at.x - this.#listener.x, at.z - this.#listener.z) : null;
    if (d !== null && d > CULL_M) return false;
    const now = this.#now();
    if (now - (this.#lastStart.get(id) ?? -Infinity) < RETRIGGER_MS) return false;
    const ctx = this.#ctx;
    const running = ctx !== null && ctx.state === 'running';
    if (running && this.#live.length >= MAX_VOICES && !this.#makeRoom(d ?? 0)) return false;
    this.#lastStart.set(id, now);
    this.played.push(id);
    if (this.played.length > 64) this.played.shift();
    if (id === 'sfx_scale_ding' || id === 'sfx_digital_scale_beep' || id === 'sfx_district_fanfare') this.#duckFor(ALERT_DUCK_MS);
    const bus = opts.bus ?? busOf(id);
    const out = this.#buses.get(bus);
    if (!ctx || !running || !out) return true;
    const t0 = ctx.currentTime;
    let dest: AudioNode = out;
    let panner: PannerNode | null = null;
    if (at) {
      panner = this.#panner(ctx, at.x, at.y ?? this.ground(at.x, at.z) + 1, at.z, t0);
      panner.connect(out);
      dest = panner;
    }
    const rate = 2 ** ((opts.cents ?? 0) / 1200);
    const sources: AudioScheduledSourceNode[] = [];
    let pending = 0;
    const entry: Live = {
      d,
      bus,
      stop: () => {
        for (const src of sources) {
          try {
            src.stop();
          } catch {
            // already stopped
          }
        }
      }
    };
    const ended = (): void => {
      pending -= 1;
      if (pending > 0) return;
      panner?.disconnect();
      const i = this.#live.indexOf(entry);
      if (i >= 0) this.#live.splice(i, 1);
    };
    for (const layer of SFX[id]) {
      pending += 1;
      sources.push(this.#layer(ctx, dest, layer, t0 + (layer.delay ?? 0), opts.gain ?? 1, rate, ended));
    }
    this.#live.push(entry);
    return true;
  }

  /** Over the cap: false (drop the new one) when it is farther than every live one, else the oldest positioned one stops. */
  #makeRoom(d: number): boolean {
    const far = Math.max(...this.#live.map((l) => l.d ?? 0));
    if (d > far) return false;
    const i = this.#live.findIndex((l) => l.d !== null); // non-positioned sounds (own tools, UI) are never stopped
    if (i < 0) return true;
    const [old] = this.#live.splice(i, 1);
    old?.stop();
    return true;
  }

  /** Ambient events (H.4): at most 2 at once. */
  get ambientLive(): number {
    return this.#live.filter((l) => l.bus === 'ambient').length;
  }

  #duckFor(ms: number): void {
    this.beginDuck();
    const timer = setTimeout(() => {
      this.#duckTimers.delete(timer);
      this.endDuck();
    }, ms);
    this.#duckTimers.add(timer);
  }

  #panner(ctx: AudioContext, x: number, y: number, z: number, t: number): PannerNode {
    const p = ctx.createPanner();
    p.panningModel = PANNER.panningModel;
    p.distanceModel = PANNER.distanceModel;
    p.refDistance = PANNER.refDistance;
    p.maxDistance = PANNER.maxDistance;
    p.rolloffFactor = PANNER.rolloffFactor;
    placePanner(p, x, y, z, t);
    return p;
  }

  #layer(ctx: AudioContext, dest: AudioNode, layer: SfxLayer, t: number, level: number, rate: number, onEnded: () => void): AudioScheduledSourceNode {
    const end = t + layer.attack + layer.decay;
    let src: AudioScheduledSourceNode;
    if (layer.src === 'noise') {
      const noise = ctx.createBufferSource();
      noise.buffer = this.#noiseBuffer(ctx);
      noise.loop = true;
      noise.playbackRate.value = rate;
      src = noise;
    } else {
      const osc = ctx.createOscillator();
      osc.type = layer.src;
      osc.frequency.setValueAtTime((layer.freq ?? 440) * rate, t);
      if (layer.freqEnd) osc.frequency.exponentialRampToValueAtTime(layer.freqEnd * rate, end);
      src = osc;
    }
    const nodes: AudioNode[] = [src];
    if (layer.filter) {
      const filter = ctx.createBiquadFilter();
      filter.type = layer.filter.type;
      filter.frequency.setValueAtTime(layer.filter.freq, t);
      if (layer.filter.freqEnd) filter.frequency.exponentialRampToValueAtTime(layer.filter.freqEnd, end);
      filter.Q.value = layer.filter.q ?? 0.9;
      nodes.push(filter);
    }
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(Math.max(0.0002, layer.gain * level), t + layer.attack);
    gain.gain.exponentialRampToValueAtTime(0.0001, end);
    nodes.push(gain);
    if (layer.tremolo) {
      const trem = ctx.createGain();
      const lfo = ctx.createOscillator();
      const depth = ctx.createGain();
      lfo.frequency.value = layer.tremolo;
      depth.gain.value = 0.5;
      trem.gain.value = 0.5;
      lfo.connect(depth).connect(trem.gain);
      lfo.start(t);
      lfo.stop(end + 0.02);
      lfo.onended = () => {
        lfo.disconnect();
        depth.disconnect();
      };
      nodes.push(trem);
    }
    for (let i = 0; i < nodes.length - 1; i++) {
      const a = nodes[i];
      const b = nodes[i + 1];
      if (a && b) a.connect(b);
    }
    nodes[nodes.length - 1]?.connect(dest);
    src.start(t);
    src.stop(end + 0.02);
    src.onended = () => {
      for (const node of nodes) node.disconnect();
      onEnded();
    };
    return src;
  }

  #startLoop(ctx: AudioContext, kind: EngineKind, at: SoundAt | undefined): Loop | null {
    const out = this.#buses.get('engines');
    if (!out) return null;
    const spec = ENGINES[kind];
    const osc = ctx.createOscillator();
    osc.type = spec.osc;
    osc.frequency.value = spec.idleHz;
    const gain = ctx.createGain();
    gain.gain.value = spec.gain;
    const panner = at ? this.#panner(ctx, at.x, at.y ?? this.ground(at.x, at.z) + 1, at.z, ctx.currentTime) : null;
    osc.connect(gain).connect(panner ?? out);
    panner?.connect(out);
    osc.start();
    return { kind, osc, gain, panner };
  }

  #stopLoop(loop: Loop): void {
    loop.osc.stop();
    loop.osc.disconnect();
    loop.gain.disconnect();
    loop.panner?.disconnect();
  }

  #pitch(ctx: AudioContext, loop: Loop, speed01: number): void {
    const spec = ENGINES[loop.kind];
    const s = Math.min(1, Math.max(0, speed01));
    loop.osc.frequency.setTargetAtTime(spec.idleHz + (spec.topHz - spec.idleHz) * s, ctx.currentTime, 0.08);
  }

  /** The own vehicle's engine loop on the engines bus, panned at the vehicle: pitch from `speed01`; null stops it. */
  setEngine(kind: EngineKind | null, speed01: number, at?: SoundAt): void {
    this.engineKind = kind;
    const ctx = this.#ctx;
    if (this.#engine && this.#engine.kind !== kind) this.#stopEngine();
    if (!kind || !ctx || ctx.state !== 'running') return;
    this.#engine ??= this.#startLoop(ctx, kind, at);
    const e = this.#engine;
    if (!e) return;
    this.#pitch(ctx, e, speed01);
    if (e.panner && at) placePanner(e.panner, at.x, at.y ?? this.ground(at.x, at.z) + 1, at.z, ctx.currentTime);
  }

  #stopEngine(): void {
    const e = this.#engine;
    this.#engine = null;
    if (e) this.#stopLoop(e);
  }

  /** Vehicle ids whose remote engine loop runs (tests / debug). */
  get remoteEngineIds(): number[] {
    return [...this.#remote.keys()];
  }

  /**
   * Others' engines (H.3): only the 3 nearest within 60 m run, each panned at its vehicle; the Doppler
   * detune comes from the frame-to-frame motion of the source against the listener's. `dt` in seconds.
   */
  setRemoteEngines(rows: readonly RemoteEngine[], dt: number): void {
    const l = this.#listener;
    const prevL = this.#listenerPrev ?? { x: l.x, z: l.z };
    this.#listenerPrev = { x: l.x, z: l.z };
    const keep = pickRemoteEngines(rows, l.x, l.z);
    const ids = new Set(keep.map((r) => r.id));
    for (const [id, loop] of this.#remote) {
      if (ids.has(id) && keep.find((r) => r.id === id)?.kind === loop.kind) continue;
      this.#stopLoop(loop);
      this.#remote.delete(id);
    }
    const ctx = this.#ctx;
    if (!ctx || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    for (const r of keep) {
      let loop = this.#remote.get(r.id);
      if (!loop) {
        const started = this.#startLoop(ctx, r.kind, r);
        if (!started) continue;
        loop = { ...started, x: r.x, z: r.z };
        this.#remote.set(r.id, loop);
      }
      this.#pitch(ctx, loop, r.speed01);
      const dx = l.x - r.x;
      const dz = l.z - r.z;
      const dist = Math.hypot(dx, dz);
      if (dt > 0 && dist > 1e-3) {
        const vRad = (((r.x - loop.x) / dt - (l.x - prevL.x) / dt) * dx + ((r.z - loop.z) / dt - (l.z - prevL.z) / dt) * dz) / dist;
        loop.osc.detune.setTargetAtTime(dopplerCents(vRad), t, RAMP_TC);
      }
      loop.x = r.x;
      loop.z = r.z;
      if (loop.panner) placePanner(loop.panner, r.x, this.ground(r.x, r.z) + 1, r.z, t);
    }
  }

  /** The ambient bed (H.4) under the listener; a change settles over ≈ 2 s. Null stops it. */
  setAmbientBed(p: BedParams | null): void {
    const ctx = this.#ctx;
    const out = this.#buses.get('ambient');
    const key = p ? JSON.stringify(p) : '';
    if (!ctx || !out || ctx.state !== 'running' || key === this.#bedKey) return;
    this.#bedKey = key;
    if (!p) {
      this.#stopBed();
      return;
    }
    const bed = (this.#bed ??= this.#startBed(ctx, out));
    const t = ctx.currentTime;
    const to = (param: AudioParam, v: number): void => void param.setTargetAtTime(v, t, BED_TC);
    bed.filter.type = p.filter;
    to(bed.filter.frequency, p.freq);
    to(bed.filter.Q, p.q);
    to(bed.noiseGain.gain, p.noiseGain);
    to(bed.drone.frequency, p.droneHz);
    to(bed.droneGain.gain, p.droneGain);
    to(bed.lfo.frequency, Math.max(0.01, p.amHz));
    to(bed.depth.gain, p.amDepth / 2);
    to(bed.am.gain, 1 - p.amDepth / 2);
    to(bed.humGain.gain, p.humGain);
    to(bed.rainGain.gain, p.rainGain);
    if (this.#ambientLp) to(this.#ambientLp.frequency, p.lowpass);
  }

  #startBed(ctx: AudioContext, out: AudioNode): Bed {
    const loopNoise = (): AudioBufferSourceNode => {
      const n = ctx.createBufferSource();
      n.buffer = this.#noiseBuffer(ctx);
      n.loop = true;
      return n;
    };
    const silent = (): GainNode => {
      const g = ctx.createGain();
      g.gain.value = 0;
      return g;
    };
    const noise = loopNoise();
    const filter = ctx.createBiquadFilter();
    const am = ctx.createGain();
    const lfo = ctx.createOscillator();
    const depth = silent();
    const noiseGain = silent();
    lfo.connect(depth).connect(am.gain);
    noise.connect(filter).connect(am).connect(noiseGain).connect(out);
    const drone = ctx.createOscillator();
    drone.type = 'sawtooth';
    const droneGain = silent();
    drone.connect(droneGain).connect(out);
    const hum = ctx.createOscillator();
    hum.type = 'sine';
    hum.frequency.value = 55;
    const humGain = silent();
    hum.connect(humGain).connect(out);
    const rain = loopNoise();
    const rainFilter = ctx.createBiquadFilter();
    rainFilter.type = 'highpass';
    rainFilter.frequency.value = 4000;
    const rainGain = silent();
    rain.connect(rainFilter).connect(rainGain).connect(out);
    for (const s of [noise, lfo, drone, hum, rain]) s.start();
    return { noise, filter, am, lfo, depth, noiseGain, drone, droneGain, hum, humGain, rain, rainFilter, rainGain };
  }

  #stopBed(): void {
    const bed = this.#bed;
    this.#bed = null;
    this.#bedKey = '';
    if (!bed) return;
    for (const s of [bed.noise, bed.lfo, bed.drone, bed.hum, bed.rain]) s.stop();
    for (const n of Object.values(bed)) n.disconnect();
  }

  /** The radio runs (tests / HUD). */
  get radioOn(): boolean {
    return this.#radio !== null || this.#radioWanted;
  }

  #radioWanted = false;

  /**
   * In-cabin radio (132): music bus, panned at the vehicle, through lowpass 3 kHz → highpass 300 Hz → a light
   * overdrive; `at` null switches it off. `seed` starts the segment's melody.
   */
  setRadio(at: SoundAt | null, seed = 0): void {
    const ctx = this.#ctx;
    if (!at) {
      this.#radioWanted = false;
      const r = this.#radio;
      this.#radio = null;
      if (r) {
        r.synth.stop();
        r.input.disconnect();
        for (const n of r.nodes) n.disconnect();
      }
      return;
    }
    this.#radioWanted = true;
    const out = this.#buses.get('music');
    if (!ctx || !out || ctx.state !== 'running') return;
    const y = at.y ?? this.ground(at.x, at.z) + 1;
    if (this.#radio) {
      placePanner(this.#radio.panner, at.x, y, at.z, ctx.currentTime);
      this.#radio.synth.update(ctx.currentTime);
      return;
    }
    const input = ctx.createGain();
    const lp = ctx.createBiquadFilter();
    lp.type = 'lowpass';
    lp.frequency.value = 3000;
    const hp = ctx.createBiquadFilter();
    hp.type = 'highpass';
    hp.frequency.value = 300;
    const shaper = ctx.createWaveShaper();
    shaper.curve = overdriveCurve(8);
    const panner = this.#panner(ctx, at.x, y, at.z, ctx.currentTime);
    input.connect(lp).connect(hp).connect(shaper).connect(panner).connect(out);
    const synth = new RadioSynth(ctx, input, seed);
    this.#radio = { input, nodes: [lp, hp, shaper, panner], panner, synth };
    synth.update(ctx.currentTime);
  }

  /** A new radio segment's melody. */
  setRadioSeed(seed: number): void {
    this.#radio?.synth.setSeed(seed);
  }

  /** Low thump when landing from a jump. */
  land(): void {
    const ctx = this.#ctx;
    const out = this.#buses.get('footsteps');
    if (!ctx || !out || ctx.state !== 'running') return;
    const t = ctx.currentTime;
    const osc = ctx.createOscillator();
    osc.type = 'sine';
    osc.frequency.setValueAtTime(110, t);
    osc.frequency.exponentialRampToValueAtTime(45, t + 0.15);
    const gain = ctx.createGain();
    gain.gain.setValueAtTime(0.35, t);
    gain.gain.exponentialRampToValueAtTime(0.001, t + 0.18);
    osc.connect(gain).connect(out);
    osc.start(t);
    osc.stop(t + 0.2);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }

  /** Spec 24 chime when a hex reaches 90 %: a bright two-note bell (E6 then B6) with partials. */
  chime(): void {
    const ctx = this.#ctx;
    const out = this.#buses.get('sfx');
    if (!ctx || !out || ctx.state !== 'running') return;
    const t0 = ctx.currentTime;
    for (const [freq, delay] of [[1318.5, 0], [1975.5, 0.14]] as const) {
      for (const [ratio, level] of [[1, 0.22], [2.76, 0.07], [5.4, 0.03]] as const) {
        const t = t0 + delay;
        const osc = ctx.createOscillator();
        osc.type = 'sine';
        osc.frequency.setValueAtTime(freq * ratio, t);
        const gain = ctx.createGain();
        gain.gain.setValueAtTime(0.0001, t);
        gain.gain.exponentialRampToValueAtTime(level, t + 0.008);
        gain.gain.exponentialRampToValueAtTime(0.0001, t + 1.1 / ratio + 0.25);
        osc.connect(gain).connect(out);
        osc.start(t);
        osc.stop(t + 1.5);
        osc.onended = () => {
          osc.disconnect();
          gain.disconnect();
        };
      }
    }
  }

  dispose(): void {
    this.#stopEngine();
    for (const loop of this.#remote.values()) this.#stopLoop(loop);
    this.#remote.clear();
    this.#stopBed();
    this.setRadio(null);
    for (const l of this.#live) l.stop();
    this.#live.length = 0;
    for (const timer of this.#duckTimers) clearTimeout(timer);
    this.#duckTimers.clear();
    this.#duckCount = 0;
    if (this.#onVisibility) document.removeEventListener('visibilitychange', this.#onVisibility);
    this.#onVisibility = null;
    this.#master?.disconnect();
    this.#ctx?.close().catch(() => {});
    this.#ctx = null;
    this.#master = null;
    this.#duck = null;
    this.#ambientLp = null;
    this.#buses = new Map();
    this.#noise = null;
  }

  #noiseBuffer(ctx: AudioContext): AudioBuffer {
    if (this.#noise) return this.#noise;
    const buffer = ctx.createBuffer(1, Math.floor(ctx.sampleRate * 0.2), ctx.sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < data.length; i++) data[i] = Math.random() * 2 - 1;
    this.#noise = buffer;
    return buffer;
  }
}
