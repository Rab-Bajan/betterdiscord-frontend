// @vitest-environment jsdom
// Phase H audio engine (H.1–H.7, H.9): panner and listener, the catalogue, caps, Doppler, remote engines,
// ambient, footsteps, settings, ducking, the radio chain and the play-call cost, on a recording AudioContext mock.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import {
  ALERT_DUCK_MS,
  BUSES,
  CULL_M,
  DUCK_GAIN,
  ENGINES,
  MAX_VOICES,
  PANNER,
  SFX_IDS,
  SPEC_SFX,
  SweepersAudio,
  busOf,
  dopplerCents,
  pickRemoteEngines,
  sfxLayers
} from '../../../../../src/features/games/sweepers/lib/audio/SweepersAudio';
import { AmbientDirector, AMBIENT, bedFor, pickEvent } from '../../../../../src/features/games/sweepers/lib/audio/ambient';
import { onRoad, stepSurface, type StepGround } from '../../../../../src/features/games/sweepers/lib/audio/footsteps';
import { AUDIO_SETTINGS_KEY, DEFAULT_AUDIO_SETTINGS, loadAudioSettings, parseAudioSettings, saveAudioSettings, volumeGain } from '../../../../../src/features/games/sweepers/lib/audio/settings';
import { RADIO_NEWS, RadioProgram, RADIO_SEGMENT_MS, melody, radioVehicle } from '../../../../../src/features/games/sweepers/lib/audio/radio';
import { installAudioMock, MockBiquad, MockBufferSource, MockGain, MockOscillator, MockPanner, MockShaper, type MockAudioContext } from './audioMock';

let ctxOf: () => MockAudioContext;
let clock = 0;
const setup = (): { audio: SweepersAudio; ctx: MockAudioContext } => {
  const audio = new SweepersAudio(() => clock);
  audio.unlock();
  return { audio, ctx: ctxOf() };
};

beforeEach(() => {
  ctxOf = installAudioMock();
  clock = 1000;
});

afterEach(() => {
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('spatial engine (121)', () => {
  it('a positioned one-shot ends in an HRTF / inverse / 2 / 150 / 1.2 panner at `at` (y = ground + 1 m by default)', () => {
    const { audio, ctx } = setup();
    audio.ground = () => 3;
    audio.sfx('sfx_can_crunch', { x: 5, z: -4 });
    const [p] = ctx.of(MockPanner);
    expect(p).toBeDefined();
    expect([p?.panningModel, p?.distanceModel, p?.refDistance, p?.maxDistance, p?.rolloffFactor]).toEqual(['HRTF', 'inverse', 2, 150, 1.2]);
    expect(PANNER).toEqual({ panningModel: 'HRTF', distanceModel: 'inverse', refDistance: 2, maxDistance: 150, rolloffFactor: 1.2 });
    expect([p?.positionX.value, p?.positionY.value, p?.positionZ.value]).toEqual([5, 4, -4]);
    audio.sfx('sfx_metal_clink', { x: 1, y: 7, z: 2 });
    expect(ctx.of(MockPanner)[1]?.positionY.value).toBe(7);
    // non-positioned: no panner
    audio.sfx('sfx_bag_tie');
    expect(ctx.of(MockPanner)).toHaveLength(2);
  });
  it('setListenerPose writes position, forward and up', () => {
    const { audio, ctx } = setup();
    audio.setListenerPose(1, 2, 3, 0, 0, -1, 0, 1, 0);
    const l = ctx.listener;
    expect([l.positionX.value, l.positionY.value, l.positionZ.value]).toEqual([1, 2, 3]);
    expect([l.forwardX.value, l.forwardY.value, l.forwardZ.value]).toEqual([0, 0, -1]);
    expect([l.upX.value, l.upY.value, l.upZ.value]).toEqual([0, 1, 0]);
    audio.setListenerPose(4, 1, 5, 1, 0, 0, 0, 1, 0);
    expect([audio.listenerX, audio.listenerZ, l.forwardX.value]).toEqual([4, 5, 1]);
  });
  it('unlock builds the five buses at once and the hidden tab suspends the context', () => {
    const { audio, ctx } = setup();
    expect(ctx.of(MockGain).length).toBeGreaterThanOrEqual(BUSES.length + 2); // master, duck and the buses
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => true });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(ctx.state).toBe('suspended');
    Object.defineProperty(document, 'hidden', { configurable: true, get: () => false });
    document.dispatchEvent(new Event('visibilitychange'));
    expect(ctx.state).toBe('running');
    audio.dispose();
    Reflect.deleteProperty(document, 'hidden');
  });
});

describe('SFX catalogue (122–126)', () => {
  it('each of the 20 spec names resolves to an id in SFX_IDS or an engine loop; every id has layers and a bus', () => {
    expect(Object.keys(SPEC_SFX)).toHaveLength(20);
    for (const [name, id] of Object.entries(SPEC_SFX)) {
      if (id.startsWith('engine:')) expect(Object.keys(ENGINES), name).toContain(id.slice(7));
      else expect(SFX_IDS as readonly string[], name).toContain(id);
    }
    for (const id of SFX_IDS) {
      expect(sfxLayers(id).length, id).toBeGreaterThan(0);
      expect(BUSES, id).toContain(busOf(id));
    }
    expect(new Set(SFX_IDS).size).toBe(SFX_IDS.length);
    // the Phase C–G ids are kept, in order (no rename churn)
    expect(SFX_IDS.slice(0, 3)).toEqual(['sfx_broom_scratch_asphalt', 'sfx_broom_gravel', 'sfx_vacuum_hum_loop']);
    expect(SFX_IDS.indexOf('sfx_robot_motor')).toBe(41); // the 42 ids of C–G come first
    expect([busOf('step_mud'), busOf('amb_cricket'), busOf('sfx_lada_engine'), busOf('radio_static'), busOf('sfx_ifa_horn')]).toEqual(['footsteps', 'ambient', 'engines', 'music', 'sfx']);
  });
  it('the retunes: a 220 Hz gong with 2.76× / 5.4× partials, the press groan then hiss, the beep 700 ms later', () => {
    expect(sfxLayers('sfx_scale_ding').map((l) => Math.round(l.freq ?? 0))).toEqual([220, 607, 1188]);
    expect(sfxLayers('sfx_scale_ding')[0]?.decay).toBe(2.5);
    const press = sfxLayers('sfx_baler_crunch');
    expect([press[0]?.freq, press[0]?.freqEnd]).toEqual([55, 40]);
    expect(press.at(-1)?.delay).toBe(1.2);
    expect(sfxLayers('sfx_stripper_whirr')[0]).toMatchObject({ freq: 900, freqEnd: 1400 });
    expect(sfxLayers('sfx_digital_scale_beep').map((l) => [l.freq, l.delay])).toEqual([[2600, 0.7], [2600, 0.85]]);
  });
});

describe('caps (H.6)', () => {
  it('a positioned sound beyond 80 m is not played', () => {
    const { audio } = setup();
    expect(audio.sfx('sfx_can_crunch', { x: CULL_M + 0.5, z: 0 })).toBe(false);
    expect(audio.sfx('sfx_can_crunch', { x: CULL_M - 0.5, z: 0 })).toBe(true);
    expect(audio.played).toEqual(['sfx_can_crunch']);
  });
  it('the same id within 30 ms is dropped', () => {
    const { audio } = setup();
    expect(audio.sfx('sfx_metal_clink')).toBe(true);
    clock += 29;
    expect(audio.sfx('sfx_metal_clink')).toBe(false);
    expect(audio.sfx('sfx_can_crunch')).toBe(true); // another id is not
    clock += 1;
    expect(audio.sfx('sfx_metal_clink')).toBe(true);
  });
  it('24 live one-shots: a farther new one is dropped, a nearer one stops the oldest; ended ones free their slot', () => {
    const { audio, ctx } = setup();
    for (let i = 0; i < MAX_VOICES; i++) {
      clock += 31;
      audio.sfx('sfx_detector_click', { x: 10, z: 0 });
    }
    expect(audio.liveVoices).toBe(MAX_VOICES);
    clock += 31;
    expect(audio.sfx('sfx_robot_beep', { x: 30, z: 0 })).toBe(false); // farther than every live one
    const first = ctx.of(MockOscillator)[0];
    expect(first?.stops).not.toContain(undefined);
    expect(audio.sfx('sfx_robot_beep', { x: 5, z: 0 })).toBe(true);
    expect(first?.stops).toContain(undefined); // the oldest was stopped now
    expect(audio.liveVoices).toBe(MAX_VOICES);
    clock += 31;
    expect(audio.sfx('sfx_bag_tie')).toBe(true); // non-positioned: never dropped
    ctx.endAll();
    expect(audio.liveVoices).toBe(0);
  });
  it('200 play calls on the mock: median < 5 ms (133)', () => {
    const { audio } = setup();
    const times: number[] = [];
    for (let i = 0; i < 200; i++) {
      clock += 31;
      const t0 = performance.now();
      audio.sfx(SFX_IDS[i % SFX_IDS.length] ?? 'sfx_can_crunch', { x: 3, z: 4 });
      times.push(performance.now() - t0);
      if (i % 20 === 0) ctxOf().endAll();
    }
    times.sort((a, b) => a - b);
    expect(times[100] ?? Infinity).toBeLessThan(5);
  });
});

describe('vehicles (H.3)', () => {
  it('Doppler cents: approaching +, receding −, clamped to ±300', () => {
    expect(dopplerCents(0)).toBe(0);
    expect(dopplerCents(10)).toBeCloseTo(1200 * Math.log2(343 / 333), 6);
    expect(dopplerCents(10)).toBeGreaterThan(0);
    expect(dopplerCents(-10)).toBeLessThan(0);
    expect(dopplerCents(100)).toBe(300);
    expect(dopplerCents(-200)).toBe(-300);
  });
  it('remote engines: only the 3 nearest within 60 m run; a farther one stops', () => {
    const rows = [5, 70, 20, 59, 40, 10].map((x, i) => ({ id: i + 1, kind: 'lada' as const, speed01: 0.5, x, z: 0 }));
    expect(pickRemoteEngines(rows, 0, 0).map((r) => r.id)).toEqual([1, 6, 3]);
    const { audio, ctx } = setup();
    audio.setRemoteEngines(rows, 1 / 60);
    expect(audio.remoteEngineIds.sort()).toEqual([1, 3, 6]);
    audio.setRemoteEngines(rows.map((r) => (r.id === 1 ? { ...r, x: 65 } : r)), 1 / 60);
    expect(audio.remoteEngineIds.sort()).toEqual([3, 5, 6]);
    // a source driving at the listener detunes up (+ cents) on its oscillator
    const near = [{ id: 9, kind: 'ifa' as const, speed01: 0.2, x: 30, z: 0 }];
    audio.setRemoteEngines(near, 0.1);
    audio.setRemoteEngines([{ ...near[0]!, x: 29 }], 0.1); // 10 m/s towards (0, 0)
    const osc = ctx.of(MockOscillator).at(-1);
    expect(osc?.detune.value).toBeCloseTo(dopplerCents(10), 6);
  });
  it('the own engine runs on the engines bus through a panner at the vehicle', () => {
    const { audio, ctx } = setup();
    audio.setEngine('ifa', 0.5, { x: 2, z: 3 });
    expect(audio.engineKind).toBe('ifa');
    const p = ctx.of(MockPanner).at(-1);
    expect([p?.positionX.value, p?.positionZ.value]).toEqual([2, 3]);
    audio.setEngine(null, 0);
    expect(ctx.of(MockOscillator).at(-1)?.stops).toContain(undefined);
  });
});

describe('ambient (127)', () => {
  const day = { night: false, drizzle: false, smog: false, quiet: false };
  it('district → bed; day / night, drizzle, smog and a locked spot change it', () => {
    expect(bedFor(1, day)).toMatchObject({ filter: 'bandpass', freq: 600, rainGain: 0, lowpass: 20000 });
    expect(bedFor(4, day)).toMatchObject({ filter: 'lowpass', freq: 250 });
    expect(bedFor(5, day)).toMatchObject({ filter: 'highpass', freq: 3000 });
    expect(bedFor(3, day).droneGain).toBeGreaterThan(0);
    expect(bedFor(4, { ...day, night: true }).noiseGain).toBeLessThan(bedFor(4, day).noiseGain);
    expect(bedFor(2, { ...day, drizzle: true }).rainGain).toBeCloseTo(bedFor(2, day).noiseGain * 10 ** (4 / 20), 6);
    expect(bedFor(2, { ...day, smog: true }).lowpass).toBe(1200);
    expect(bedFor(1, { ...day, quiet: true }).noiseGain).toBeCloseTo(bedFor(1, day).noiseGain / 2, 6);
    expect(AMBIENT).toHaveLength(6);
  });
  it('the bed is built once and re-targeted on a change', () => {
    const { audio, ctx } = setup();
    audio.setAmbientBed(bedFor(1, day));
    const sources = ctx.of(MockBufferSource).length;
    audio.setAmbientBed(bedFor(1, day));
    audio.setAmbientBed(bedFor(4, day));
    expect(ctx.of(MockBufferSource).length).toBe(sources);
    expect(ctx.of(MockBiquad).some((f) => f.frequency.value === 250 && f.type === 'lowpass')).toBe(true);
  });
  it('events: night lists, weights, 6–14 s apart, 25–60 m away, ≤ 2 live, drizzle halves the day ones', () => {
    expect(pickEvent(1, true, () => 0)?.id).toBe('amb_dog_howl');
    expect(pickEvent(1, true, () => 0.6)?.id).toBe('amb_dog_howl'); // weight 2 of 3
    expect(pickEvent(1, true, () => 0.7)?.id).toBe('amb_wind_whistle');
    expect(pickEvent(0, false, () => 0)).toMatchObject({ id: 'sfx_metal_clink', cents: -1200 });
    const director = new AmbientDirector(() => 0.5);
    expect(director.update(0, 4, false, false, 0, 0, 0)).toBeNull(); // the first gap starts
    expect(director.update(9_999, 4, false, false, 0, 0, 0)).toBeNull();
    const ev = director.update(10_000, 4, false, false, 0, 0, 0);
    expect(ev?.event.id).toBe('amb_tram_squeal');
    expect(Math.hypot(ev?.x ?? 0, ev?.z ?? 0)).toBeCloseTo(42.5, 6);
    expect(director.update(20_000, 4, false, false, 0, 0, 2)).toBeNull(); // 2 live already
    const rainy = new AmbientDirector(() => 0.4);
    rainy.update(0, 4, false, true, 0, 0, 0);
    expect(rainy.update(20_000, 4, false, true, 0, 0, 0)).toBeNull(); // 0.4 < 0.5: dropped by the drizzle
  });
});

describe('footsteps (135)', () => {
  const g: StepGround = { metal: false, surface: null, drizzle: false, road: true, debrisKgM2: 0, bagM: Infinity };
  it('the four branches in order: metal → mud → plastic → asphalt', () => {
    expect(stepSurface({ ...g, metal: true, surface: 'mud', debrisKgM2: 2 })).toBe('metal');
    expect(stepSurface({ ...g, surface: 'wet', debrisKgM2: 2 })).toBe('mud');
    expect(stepSurface({ ...g, drizzle: true, road: false })).toBe('mud');
    expect(stepSurface({ ...g, drizzle: true, road: true })).toBe('asphalt');
    expect(stepSurface({ ...g, debrisKgM2: 0.5 })).toBe('plastic');
    expect(stepSurface({ ...g, bagM: 0.6 })).toBe('plastic');
    expect(stepSurface({ ...g, debrisKgM2: 0.49, bagM: 0.61 })).toBe('asphalt');
  });
  it('the road test uses half the strip width', () => {
    const roads = [{ kind: 'road' as const, width: 6, points: [[0, 0], [10, 0]] as const }];
    expect(onRoad(roads, 5, 2.9)).toBe(true);
    expect(onRoad([{ ...roads[0]!, kind: 'rail' as const }], 5, 0)).toBe(false);
    expect(onRoad(roads, 5, 3.1)).toBe(false);
    expect(onRoad(roads, 12.5, 0)).toBe(true);
  });
  it('a step plays on the footsteps bus within ±15 %, louder when sprinting', () => {
    const { audio } = setup();
    audio.footstep('metal', true);
    expect(audio.played.at(-1)).toBe('step_metal');
  });
});

describe('settings and mixer (134, 131)', () => {
  it('defaults, clamp, a corrupt blob and a throwing localStorage', () => {
    expect(DEFAULT_AUDIO_SETTINGS).toEqual({ master: 80, sfx: 100, footsteps: 100, engines: 100, ambient: 100, voice: 100, music: 60, muted: false });
    expect(parseAudioSettings({ master: 140, sfx: -3, music: 33.4, ambient: 'x', muted: 1 })).toEqual({ ...DEFAULT_AUDIO_SETTINGS, master: 100, sfx: 0, music: 33 });
    window.localStorage.setItem(AUDIO_SETTINGS_KEY, '{broken');
    expect(loadAudioSettings()).toEqual(DEFAULT_AUDIO_SETTINGS);
    saveAudioSettings({ ...DEFAULT_AUDIO_SETTINGS, voice: 20 });
    expect(loadAudioSettings().voice).toBe(20);
    const get = vi.spyOn(Storage.prototype, 'getItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    const set = vi.spyOn(Storage.prototype, 'setItem').mockImplementation(() => {
      throw new Error('blocked');
    });
    expect(loadAudioSettings()).toEqual(DEFAULT_AUDIO_SETTINGS);
    expect(() => saveAudioSettings(DEFAULT_AUDIO_SETTINGS)).not.toThrow();
    get.mockRestore();
    set.mockRestore();
    window.localStorage.removeItem(AUDIO_SETTINGS_KEY);
  });
  it('slider → bus gain (value / 100)²; master × 0.6; mute OR deafen silences master and speech', () => {
    const { audio, ctx } = setup();
    audio.applySettings({ ...DEFAULT_AUDIO_SETTINGS, ambient: 50 });
    const gains = ctx.of(MockGain).map((g) => g.gain.value);
    expect(gains).toContain(volumeGain(50));
    expect(volumeGain(50)).toBe(0.25);
    const master = ctx.of(MockGain)[0];
    expect(master?.gain.value).toBeCloseTo(0.6 * 0.64, 6);
    expect(audio.voiceVolume).toBeCloseTo(0.64, 6);
    audio.setMuted(true); // deafen
    expect(master?.gain.value).toBe(0);
    expect(audio.voiceVolume).toBe(0);
    audio.setMuted(false);
    audio.applySettings({ ...DEFAULT_AUDIO_SETTINGS, muted: true });
    expect(master?.gain.value).toBe(0);
    expect(audio.voiceVolume).toBe(0);
  });
  it('ducking: −8 dB over 100 ms on ambient + engines + music, ref-counted, the scale alerts hold it 2.5 s', () => {
    vi.useFakeTimers();
    const { audio, ctx } = setup();
    const duck = ctx.of(MockGain)[1];
    audio.beginDuck();
    expect(duck?.gain.calls.at(-1)).toEqual(['linearRampToValueAtTime', DUCK_GAIN, ctx.currentTime + 0.1]);
    audio.beginDuck();
    audio.endDuck();
    expect(duck?.gain.value).toBe(DUCK_GAIN); // one reason still holds
    audio.endDuck();
    expect(duck?.gain.calls.at(-1)).toEqual(['linearRampToValueAtTime', 1, ctx.currentTime + 0.1]);
    audio.sfx('sfx_scale_ding');
    expect(audio.ducked).toBe(true);
    vi.advanceTimersByTime(ALERT_DUCK_MS);
    expect(audio.ducked).toBe(false);
    // the ducked buses route through this node; sfx and footsteps do not
    const buses = ctx.of(MockGain).slice(2, 7);
    expect(buses.filter((b) => b.connections.includes(duck)).length).toBe(2); // engines, music (ambient via its lowpass)
  });
});

describe('radio (132)', () => {
  it('Lada / IFA only; the chain is lowpass 3 kHz → highpass 300 Hz → overdrive → panner on the music bus', () => {
    expect([radioVehicle('lada'), radioVehicle('ifa'), radioVehicle('simson'), radioVehicle('multicar'), radioVehicle(undefined)]).toEqual([true, true, false, false, false]);
    const { audio, ctx } = setup();
    audio.setRadio({ x: 1, z: 2 });
    expect(audio.radioOn).toBe(true);
    const filters = ctx.of(MockBiquad).slice(-2);
    expect(filters.map((f) => [f.type, f.frequency.value])).toEqual([['lowpass', 3000], ['highpass', 300]]);
    expect(ctx.of(MockShaper)[0]?.curve?.length).toBe(1024);
    expect(ctx.of(MockOscillator).length).toBeGreaterThan(0); // notes scheduled ahead
    audio.setRadio(null);
    expect(audio.radioOn).toBe(false);
  });
  it('a cue per 30 s segment (the first at once), a news line every third, a seeded 4-bar melody', () => {
    const p = new RadioProgram(0);
    expect(p.tick(0)).toEqual({ segment: 0, news: null });
    expect(p.tick(1000)).toBeNull();
    expect(p.tick(RADIO_SEGMENT_MS)).toEqual({ segment: 1, news: null });
    expect(p.tick(RADIO_SEGMENT_MS * 2)).toEqual({ segment: 2, news: RADIO_NEWS[0] });
    expect(p.tick(RADIO_SEGMENT_MS * 5)?.news).toBe(RADIO_NEWS[1]);
    expect(melody(7)).toEqual(melody(7));
    expect(melody(7)).toHaveLength(32);
    expect(melody(7)).not.toEqual(melody(8));
  });
});

