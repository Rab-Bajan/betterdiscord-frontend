// Phase G táblák (G.1): robottípusok, szabályállandók, hardverfejlesztések, állapotok, jelzők, riasztások
// és a hangsorok. A protokoll sorrendje az index; a szerver ugyanezt kódolja be, a G fixture rögzíti. Tiszta kód.

export interface RobotType {
  readonly key: 'bela' | 'jozsi' | 'romeo';
  readonly name: string;
  /** Bin capacity (loose kg; Józsi: bag kg). */
  readonly binKg: number;
  /** Bag slots (Józsi), 0 for loose bins. */
  readonly bags: number;
  /** Battery Wh, or diesel L (Rómeó). */
  readonly energy: number;
  readonly unit: 'Wh' | 'L';
  /** Active minutes per battery (null: diesel). */
  readonly activeMin: number | null;
  readonly mps: number;
  readonly r: number;
  /** Brush width and efficiency; null without a brush. */
  readonly brushW: number | null;
  readonly eff: number;
  /** Per-room cap. */
  readonly cap: number;
  readonly cost: number;
}

export const ROBOT_TYPES: readonly RobotType[] = [
  { key: 'bela', name: 'Robotseprű Béla', binKg: 15, bags: 0, energy: 500, unit: 'Wh', activeMin: 45, mps: 0.4, r: 0.35, brushW: 0.6, eff: 0.8, cap: 2, cost: 45_000 },
  { key: 'jozsi', name: 'Autonóm Talicska Józsi', binKg: 160, bags: 8, energy: 1000, unit: 'Wh', activeMin: 60, mps: 5, r: 0.5, brushW: null, eff: 0, cap: 4, cost: 95_000 },
  { key: 'romeo', name: 'Ipari Utcaseprő Rómeó', binKg: 400, bags: 0, energy: 20, unit: 'L', activeMin: null, mps: 12 / 3.6, r: 0.8, brushW: 1.2, eff: 0.8, cap: 3, cost: 380_000 }
];
export const T_BELA = 0;
export const T_JOZSI = 1;
export const T_ROMEO = 2;

/** Rules constants (G.1). */
export const ROBOT = {
  returnPct: 0.8,
  homePct: 0.15,
  commandPct: 0.3,
  zoneMinM: 5,
  zoneMaxM: 100,
  corridorM: 6,
  denseKgM2: 8,
  cleanKgM2: 0.3,
  jamChance: 0.03,
  avoidM: 1.5,
  /** Free / reach = r + this. */
  reachPadM: 1.5,
  noProgressM: 0.05,
  noProgressMs: 2000,
  skipsToStuck: 3,
  unloadMs: 3000,
  chargeW: 2000,
  followM: 2.5,
  tetherM: 15,
  bagPickM: 3,
  belaAreaM: 20,
  transitLPerKm: 1,
  sweepLPerKm: 2,
  waypointM: 0.3,
  /** Rómeó brush with the widened frame (upgrade 2). */
  wideBrushM: 2
} as const;

/** Hardware upgrades (117), bit = tier, team funds, at the workbench. */
export const ROBOT_UPGRADES: readonly { readonly name: string; readonly cost: number; readonly rule: string }[] = [
  { name: 'Szolár Tetőpanel', cost: 60_000, rule: 'Minden robot fogyasztása ÷ 1,4' },
  { name: 'Acél Kábelvágó Pengék', cost: 40_000, rule: 'Nem tekeredik drót a kefére' },
  { name: 'Szélesített Seprőkeret', cost: 50_000, rule: 'Rómeó kefeszélessége 2,0 m' }
];

/** Dock (109): structure type 19, one robot each, the funnel 0.5 m past its −z edge. */
export const DOCK = { type: 19, cap: 9, funnel: { x: 0, z: -2 } } as const;

/** FSM states (G.2), index = protocol. */
export const ROBOT_STATES = ['IDLE', 'TRANSIT_TO_SECTOR', 'SWEEPING_PATTERN', 'BIN_FULL_RETURN', 'UNLOADING', 'RECHARGING', 'ERROR_JAMMED', 'FOLLOW_ME', 'RETURN_HOME'] as const;
export type RobotState = (typeof ROBOT_STATES)[number];
export const STATE_LABELS: readonly string[] = ['Parkol', 'Úton a zónába', 'Takarít', 'Tele – hazafelé', 'Ürít', 'Tölt', 'Beragadt!', 'Követ', 'Hazafelé'];
export const S_UNLOADING = 4;
export const S_JAMMED = 6;
/** States that move (motor sound, avoidance). */
export const isActiveState = (state: number): boolean => state === 1 || state === 2 || state === 3 || state === 7 || state === 8;

/** `flags` bits (G.3). */
export const ROBOT_FLAGS = { hazard: 1, blocked: 2, brushes: 4, stuck: 8, dead: 16, noHopper: 32, tether: 64, onDock: 128 } as const;

/** AlertRow kinds (G.3) and their voice lines (116). */
export const ALERTS = ['binFull', 'jammed', 'lowEnergy', 'zoneClean'] as const;
export type AlertKind = (typeof ALERTS)[number];
export const VOICE_LINES: Readonly<Record<AlertKind, string>> = {
  binFull: 'Figyelem! Tartály nyolcvan százalékon. Visszatérek a bázisra, főnök!',
  jammed: 'Hiba! Drót tekeredett a kefémre, segíts már tesó!',
  lowEnergy: 'Akkumulátor lemerülőben. Kérem a töltőt!',
  zoneClean: 'A zóna tiszta, megyek haza!'
};

/** Client toasts (G.8). */
export const NO_HOPPER_TOAST = 'Nincs garat a dokkoló mellett';
export const TETHER_TOAST = 'Túl messze vagy – Józsi megállt';
export const freedToast = (name: string): string => `Kiszabadítva: ${name}`;

/** Rómeó's zone radius from a drag on the tablet map (5..100 m). */
export const clampZoneR = (r: number): number => Math.min(ROBOT.zoneMaxM, Math.max(ROBOT.zoneMinM, Math.round(r)));
