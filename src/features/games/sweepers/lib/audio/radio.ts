// Miskolc FM (132): helyi, szintetizált autórádió – 80-as évekbeli szintipop (i–VI–III–VII, 112 bpm), 30 mp-es
// szakaszok, köztük recsegés, minden harmadik szakasz egy hírmondat. Nem szinkronizált, nincs stream.

export const RADIO_BPM = 112;
export const RADIO_SEGMENT_MS = 30_000;
export const RADIO_ON_TOAST = 'Miskolc FM 88,6 – bekapcsolva';
export const RADIO_OFF_TOAST = 'Miskolc FM 88,6 – kikapcsolva';
/** H.8 DEFAULT news lines. */
export const RADIO_NEWS = [
  'Miskolc FM, hírek: az Avason ismét elszabadult egy bevásárlókocsi, a rendőrség nyomoz.',
  'Közlekedés: a Búza téren a villamos csikorog, de állítólag időben érkezik.',
  'Időjárás: ma szmog, holnap is szmog, hétvégén talán kisüt a nap.',
  'Felhívás: aki elvitte a hármas lépcsőház bojlerét, hozza vissza, nem kérdezünk semmit.'
] as const;

/** i–VI–III–VII in A minor (Am F C G): bar roots as MIDI notes (bass octave). */
export const PROGRESSION: readonly number[] = [45, 41, 48, 43];
/** Chord tones (semitones above the root) of a minor / major triad per bar. */
const CHORD: readonly (readonly number[])[] = [[0, 3, 7], [0, 4, 7], [0, 4, 7], [0, 4, 7]];
const STEPS_PER_BAR = 8; // eighths
const LOOKAHEAD_S = 0.25;

/** Deterministic 0..1 generator (mulberry32). */
export function seededRandom(seed: number): () => number {
  let a = seed >>> 0;
  return () => {
    a = (a + 0x6d2b79f5) >>> 0;
    let t = a;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** A seeded 4-bar lead: 32 eighths, each a MIDI note on the bar's chord (two octaves up) or a rest (null). */
export function melody(seed: number): (number | null)[] {
  const rnd = seededRandom(seed);
  const out: (number | null)[] = [];
  for (let bar = 0; bar < 4; bar++) {
    const root = (PROGRESSION[bar] ?? 45) + 24;
    const tones = CHORD[bar] ?? [0, 4, 7];
    for (let i = 0; i < STEPS_PER_BAR; i++) {
      if (rnd() < 0.25) out.push(null);
      else out.push(root + (tones[Math.floor(rnd() * tones.length)] ?? 0) + (rnd() < 0.2 ? 12 : 0));
    }
  }
  return out;
}

const midiHz = (n: number): number => 440 * 2 ** ((n - 69) / 12);

/** What a radio tick asks for: static at a segment start, a news line every third segment. */
export interface RadioCue {
  readonly segment: number;
  readonly news: string | null;
}

/** Segment clock from the switch-on time (ms). `tick` returns a cue once per new segment (the first at once). */
export class RadioProgram {
  readonly #start: number;
  #segment = -1;

  constructor(startMs: number) {
    this.#start = startMs;
  }

  tick(nowMs: number): RadioCue | null {
    const segment = Math.max(0, Math.floor((nowMs - this.#start) / RADIO_SEGMENT_MS));
    if (segment === this.#segment) return null;
    this.#segment = segment;
    const news = segment % 3 === 2 ? RADIO_NEWS[Math.floor(segment / 3) % RADIO_NEWS.length] ?? null : null;
    return { segment, news };
  }
}

/** Overdrive curve (the phobia `createOverdriveCurve` pattern, copied, not imported across features). */
export function overdriveCurve(amount: number, samples = 1024): Float32Array<ArrayBuffer> {
  const k = Math.max(1, amount);
  const curve = new Float32Array(samples);
  const deg = Math.PI / 180;
  for (let i = 0; i < samples; ++i) {
    const x = (i * 2) / samples - 1;
    curve[i] = ((3 + k) * x * 20 * deg) / (Math.PI + k * Math.abs(x));
  }
  return curve;
}

/** Schedules the square lead and the sawtooth bass a little ahead of the context time. */
export class RadioSynth {
  readonly #ctx: AudioContext;
  readonly #out: AudioNode;
  #notes: (number | null)[];
  #next = -1;
  #step = 0;
  #stopped = false;

  constructor(ctx: AudioContext, out: AudioNode, seed: number) {
    this.#ctx = ctx;
    this.#out = out;
    this.#notes = melody(seed);
  }

  setSeed(seed: number): void {
    this.#notes = melody(seed);
  }

  /** Schedules every eighth that starts before `time + 0.25 s`. */
  update(time: number): void {
    if (this.#stopped) return;
    const eighth = 60 / RADIO_BPM / 2;
    if (this.#next < time) this.#next = time + 0.05; // first call, or after a suspended tab
    while (this.#next < time + LOOKAHEAD_S) {
      const step = this.#step % (STEPS_PER_BAR * 4);
      const bar = Math.floor(step / STEPS_PER_BAR);
      const lead = this.#notes[step];
      if (lead !== null && lead !== undefined) this.#note('square', midiHz(lead), this.#next, eighth * 0.9, 0.05);
      if (step % 2 === 0) this.#note('sawtooth', midiHz(PROGRESSION[bar] ?? 45), this.#next, eighth * 1.8, 0.06);
      this.#next += eighth;
      this.#step += 1;
    }
  }

  stop(): void {
    this.#stopped = true;
  }

  #note(type: OscillatorType, hz: number, t: number, len: number, level: number): void {
    const osc = this.#ctx.createOscillator();
    osc.type = type;
    osc.frequency.setValueAtTime(hz, t);
    const gain = this.#ctx.createGain();
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(level, t + 0.01);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + len);
    osc.connect(gain).connect(this.#out);
    osc.start(t);
    osc.stop(t + len + 0.02);
    osc.onended = () => {
      osc.disconnect();
      gain.disconnect();
    };
  }
}

/** The radio exists in a Lada or an IFA only (132). */
export const radioVehicle = (key: string | undefined): boolean => key === 'lada' || key === 'ifa';
