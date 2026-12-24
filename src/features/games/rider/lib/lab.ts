// DNA lab: permanent research per horse. All levels of a horse unlock its super ability.
import type { Boost } from './boost';
import { HORSES, horseById, spend } from './shop';
import type { RiderSave } from './shop';

export type LabStat = 'speed' | 'accel' | 'jump';
export type LabLevels = Record<LabStat, number>;
/** The running research; `left` is seconds of riding. */
export interface LabJob { horse: string; stat: LabStat; left: number }
export interface Lab { samples: number; /** By horse id; what is missing is level 0. */ levels: Record<string, LabLevels>; job: LabJob | null }

export const LAB_STATS: readonly { id: LabStat; name: string }[] = [
  { id: 'speed', name: 'Sebesség' },
  { id: 'accel', name: 'Gyorsulás' },
  { id: 'jump', name: 'Ugrás' },
];
export const MAX_LEVEL = 5;
const PER_LEVEL = 0.02;
/** Chance that a hit drops a sample. */
export const DROP = { ped: 0.2, car: 0.35, plane: 1 } as const;
export type SampleKind = keyof typeof DROP;

export const rollSample = (kind: SampleKind, random: () => number = Math.random): boolean => random() < DROP[kind];

export const labLevel = ({ levels }: Lab, horseId: string, stat: LabStat): number => levels[horseId]?.[stat] ?? 0;

/** What it takes to get level `level` (1..5): samples, Ft and seconds of riding. */
export const researchCost = (horseId: string, level: number): { samples: number; price: number; seconds: number } => ({
  samples: level + 1,
  price: level * Math.max(horseById(horseId).price / 50, 500), // 2% of the horse per level
  seconds: 30 + 30 * level,
});

/** Pays for the next level and starts the clock. False, with `save` unchanged, when one is running, there is no next level or it is unaffordable. */
export function startResearch(save: RiderSave, horseId: string, stat: LabStat): boolean {
  const { lab } = save, level = labLevel(lab, horseId, stat) + 1;
  if (lab.job || level > MAX_LEVEL || !save.owned.includes(horseId)) return false;
  const { samples, price, seconds } = researchCost(horseId, level);
  if (lab.samples < samples || !spend(save, price)) return false;
  lab.samples -= samples;
  lab.job = { horse: horseId, stat, left: seconds };
  return true;
}

/** Lets `dt` seconds of riding pass. The job that has just finished, otherwise null. */
export function research(lab: Lab, dt: number): LabJob | null {
  const { job } = lab;
  if (!job) return null;
  job.left -= dt;
  if (job.left > 0) return null;
  (lab.levels[job.horse] ??= { speed: 0, accel: 0, jump: 0 })[job.stat]++;
  lab.job = null;
  return job;
}

export function labBoost({ lab }: RiderSave, horseId: string): Partial<Boost> {
  const at = (stat: LabStat): number => 1 + PER_LEVEL * labLevel(lab, horseId, stat);
  return { speed: at('speed'), accel: at('accel'), jump: at('jump') };
}

export const levelPercent = (level: number): string => `+${Math.round(level * PER_LEVEL * 100)}%`;

/** Every level of every stat is done. */
export const abilityUnlocked = ({ lab }: RiderSave, horseId: string): boolean =>
  LAB_STATS.every(({ id }) => labLevel(lab, horseId, id) === MAX_LEVEL);

/** localStorage is user-editable: keeps only known horses, whole levels and a job that can still finish, never throws. */
export function parseLab(raw: unknown): Lab {
  const record = (from: unknown): Record<string, unknown> => (typeof from === 'object' && from !== null ? from as Record<string, unknown> : {});
  const whole = (n: unknown, max: number): number => (Number.isSafeInteger(n) && (n as number) > 0 && (n as number) <= max ? n as number : 0);
  const stored = record(record(raw).lab);
  const lab: Lab = { samples: whole(stored.samples, Number.MAX_SAFE_INTEGER), levels: {}, job: null };
  for (const { id } of HORSES) {
    const from = record(record(stored.levels)[id]);
    const levels = { speed: whole(from.speed, MAX_LEVEL), accel: whole(from.accel, MAX_LEVEL), jump: whole(from.jump, MAX_LEVEL) };
    if (levels.speed || levels.accel || levels.jump) lab.levels[id] = levels;
  }
  const { horse, stat, left } = record(stored.job);
  const known = HORSES.find((h) => h.id === horse), of = LAB_STATS.find((s) => s.id === stat);
  if (known && of) {
    const level = labLevel(lab, known.id, of.id) + 1;
    if (level <= MAX_LEVEL && typeof left === 'number' && left > 0 && left <= researchCost(known.id, level).seconds) lab.job = { horse: known.id, stat: of.id, left };
  }
  return lab;
}
