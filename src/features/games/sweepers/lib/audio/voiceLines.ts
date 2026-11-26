// Hangsorok (128–130): Béla Bá a mérlegnél, járókelők Avason és Újgyőrben, a V-kerék 8 kiáltása. A szöveg csak
// a kliensen él; a hálózaton a kiáltás sorszáma megy. A robotok sorai a G táblában maradnak (robots/tables.ts).
import { MATERIALS } from '../economy/tables';

/** Spec 130, verbatim; index = the `line` of `miskolc:voice_shout`. */
export const SHOUT_LINES = [
  'Teli van a zsákom, segítsetek vinni!',
  'Megtaláltam a rezet! Ide a talicskával!',
  'Toljad a mérlegre, jön a lóvé!',
  'Elszakadt a seprűm, a fene egye meg!',
  'Hozzatok egy hideg Borsodit, mindjárt összeesek!',
  'Vigyázz, tolat az IFA!',
  'Indul a bálázó, dobjad bele a dobozokat!',
  'Tiszta lett az utca, mehetünk a kocsmába!'
] as const;

export const BELA_SPEAKER = 'Béla Bá';
/** Spec 128, verbatim: greeting, copper, dirty, Búza tér. */
export const BELA_LINES = [
  'Na mi van mesterek? Meghoztátok az aranyat, vagy megint csak a szemetet túrtátok?',
  'Ez tiszta vörösréz öcsém! Erre már adok rendes dohányt, menj a kasszához!',
  'Ezt a mocskot nem veszem át! Vigyétek a kommunális telepre, ne ide hordjátok a sarat!',
  'Gyerünk, dologidő van! A Búza tér még mindig úszik a sörösdobozban!'
] as const;

export const PEDESTRIAN_SPEAKER = 'Járókelő';
/** Spec 129, verbatim; the last one plays on a can pickup. */
export const PEDESTRIAN_LINES = [
  'Hé tesó! Adj má\' egy cigit, vagy egy százast a miskolci buszjegyre!',
  'Főnök! Nem kell egy jó állapotú Hajdú bojler? Most bontottam a hármas lépcsőházban!',
  'Mit sepregettek itt reggel óta? Aludni se lehet a partvistól!',
  'Hagyjad már azt a Borsodis dobozt, még volt az alján egy korty!'
] as const;

export const RADIO_SPEAKER = 'Miskolc FM';

/** H.8 DEFAULTs. */
export const BELA_RANGE_M = 40;
export const BELA_GAP_MS = 20_000;
export const BELA_GREET_MS = 120_000;
export const SHOUT_RANGE_M = 60;
export const PEDESTRIAN_MS: readonly [number, number] = [90_000, 180_000];
export const PEDESTRIAN_CAN_CHANCE = 0.2;
export const PEDESTRIAN_DISTRICTS: ReadonlySet<number> = new Set([1, 2]);
/** Búza tér below this cleanliness (%) earns line 4. */
const BUZA_CLEAN = 90;

/** The weighing line (128): dirty → copper → Búza tér < 90 % → silent. */
export function belaWeighedLine(w: { readonly dirtyFt: number; readonly lines: readonly { readonly mat: number }[] }, buzaClean: number | null): string | null {
  if (w.dirtyFt > 0) return BELA_LINES[2];
  if (w.lines.some((l) => MATERIALS[l.mat]?.key === 'copper')) return BELA_LINES[1];
  if (buzaClean !== null && buzaClean < BUZA_CLEAN) return BELA_LINES[3];
  return null;
}

/** Béla Bá's cooldowns: one line per 20 s, the greeting once per 120 s. */
export class BelaBa {
  #last = -Infinity;
  #greet = -Infinity;

  /** Entering a scale rect. */
  greet(now: number): string | null {
    if (now - this.#greet < BELA_GREET_MS || now - this.#last < BELA_GAP_MS) return null;
    this.#greet = now;
    this.#last = now;
    return BELA_LINES[0];
  }

  /** On `scale_weighed`, `line` from `belaWeighedLine`. */
  weighed(now: number, line: string | null): string | null {
    if (line === null || now - this.#last < BELA_GAP_MS) return null;
    this.#last = now;
    return line;
  }
}

/** Bodiless pedestrians (129): on foot in Avas / Újgyőri every 90–180 s; the can line at a pickup (20 %), same 90 s gap. */
export class Pedestrians {
  #last = -Infinity;
  #next: number | null = null;
  readonly #rnd: () => number;

  constructor(rnd: () => number = Math.random) {
    this.#rnd = rnd;
  }

  update(now: number, district: number | null, onFoot: boolean): string | null {
    if (!onFoot || district === null || !PEDESTRIAN_DISTRICTS.has(district)) return null;
    this.#next ??= now + this.#gap();
    if (now < this.#next) return null;
    this.#speak(now);
    return PEDESTRIAN_LINES[Math.floor(this.#rnd() * 3)] ?? PEDESTRIAN_LINES[0];
  }

  canPickup(now: number, district: number | null): string | null {
    if (district === null || !PEDESTRIAN_DISTRICTS.has(district) || now - this.#last < PEDESTRIAN_MS[0] || this.#rnd() >= PEDESTRIAN_CAN_CHANCE) return null;
    this.#speak(now);
    return PEDESTRIAN_LINES[3];
  }

  #speak(now: number): void {
    this.#last = now;
    this.#next = now + this.#gap();
  }

  #gap(): number {
    return PEDESTRIAN_MS[0] + this.#rnd() * (PEDESTRIAN_MS[1] - PEDESTRIAN_MS[0]);
  }
}

/** The shout wheel (130): 8 sectors clockwise from the top; mouse travel ≤ 30 px selects none. */
export const WHEEL_DEADZONE_PX = 30;
export function wheelSector(dx: number, dy: number): number | null {
  if (Math.hypot(dx, dy) <= WHEEL_DEADZONE_PX) return null;
  const a = Math.atan2(dx, -dy); // 0 = up, clockwise
  return Math.floor(((a + Math.PI * 2 + Math.PI / 8) % (Math.PI * 2)) / (Math.PI / 4)) % 8;
}

/** A shout is heard within 60 m of the shouter; the shouter always hears their own. */
export const shoutAudible = (s: { readonly id: number; readonly x: number; readonly z: number }, listener: { readonly x: number; readonly z: number }, selfId: number | null): boolean =>
  s.id === selfId || Math.hypot(s.x - listener.x, s.z - listener.z) <= SHOUT_RANGE_M;
