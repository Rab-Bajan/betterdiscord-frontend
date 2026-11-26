// MiskolcSweepers Phase G protokoll (G.3–G.5): robotsorok, riasztások, `robot_update` és a robot-ackok őrzői.
// Minden bejövő payload `unknown`; a hibás sor egyenként esik ki, a foglalás korlátos.
import { isRecord, isString } from '../../../shared/lib/guards';
import { ALERTS, ROBOT_FLAGS, ROBOT_STATES, ROBOT_TYPES, type AlertKind } from './lib/robots/tables';
import type { Refusal } from './debrisTypes';
import { parseSold, type SoldKg } from './coopTypes';

const isInt = (value: unknown): value is number => Number.isInteger(value);
const isFiniteNumber = (value: unknown): value is number => typeof value === 'number' && Number.isFinite(value);
const intIn = (value: unknown, lo: number, hi: number): value is number => isInt(value) && value >= lo && value <= hi;
const MAX_ROWS = 64;

/** One decoded `RobotRow` (metres, radians, kg; energy 0..1 of the type's capacity). */
export interface Robot {
  readonly id: number;
  readonly type: number;
  readonly x: number;
  readonly z: number;
  readonly rotY: number;
  readonly state: number;
  readonly energy: number;
  readonly binKg: number;
  readonly hazard: boolean;
  readonly blocked: boolean;
  readonly brushes: boolean;
  readonly stuck: boolean;
  readonly dead: boolean;
  readonly noHopper: boolean;
  readonly tether: boolean;
  readonly onDock: boolean;
  /** Dock structure id, the followed player (short id, 0 none). */
  readonly dock: number;
  readonly follow: number;
  /** Rómeó's zone (m), null when none. */
  readonly zone: { readonly x: number; readonly z: number; readonly r: number } | null;
}

/** `AlertRow = [robotId, alert, cmdBy]`. */
export interface RobotAlert {
  readonly id: number;
  readonly kind: AlertKind;
  readonly cmdBy: number;
}

export interface RobotInit {
  readonly rows: readonly Robot[];
  readonly upg: number;
}

/** `miskolc:robot_update` (G.5); absent lists are empty, `upg` null when not sent. */
export interface RobotUpdate {
  readonly t: number;
  readonly rows: readonly Robot[];
  readonly upg: number | null;
  readonly alerts: readonly RobotAlert[];
}

type RobotFlags = Pick<Robot, 'hazard' | 'blocked' | 'brushes' | 'stuck' | 'dead' | 'noHopper' | 'tether' | 'onDock'>;

/** `flags` bits (G.3). */
export function decodeRobotFlags(flags: number): RobotFlags {
  const on = (bit: number): boolean => (flags & bit) !== 0;
  const f = ROBOT_FLAGS;
  return { hazard: on(f.hazard), blocked: on(f.blocked), brushes: on(f.brushes), stuck: on(f.stuck), dead: on(f.dead), noHopper: on(f.noHopper), tether: on(f.tether), onDock: on(f.onDock) };
}

/** `[id, type, xCm, zCm, rot16, state, energyPm, binKgDg, flags, dock, follow, zxM, zzM, zrM]`; null when malformed. */
export function decodeRobotRow(value: unknown): Robot | null {
  if (!Array.isArray(value) || value.length < 14) return null;
  const [id, type, xCm, zCm, rot16, state, energyPm, binKgDg, flags, dock, follow, zx, zz, zr]: unknown[] = value;
  if (!intIn(id, 1, 15) || !intIn(type, 0, ROBOT_TYPES.length - 1) || !isInt(xCm) || !isInt(zCm) || !intIn(rot16, 0, 65535)) return null;
  if (!intIn(state, 0, ROBOT_STATES.length - 1) || !intIn(energyPm, 0, 1000) || !intIn(binKgDg, 0, 1e7) || !intIn(flags, 0, 255)) return null;
  if (!intIn(dock, 0, 65535) || !intIn(follow, 0, 65535) || !isFiniteNumber(zx) || !isFiniteNumber(zz) || !isFiniteNumber(zr) || zr < 0) return null;
  return {
    id,
    type,
    x: xCm / 100,
    z: zCm / 100,
    rotY: (rot16 / 65536) * Math.PI * 2,
    state,
    energy: energyPm / 1000,
    binKg: binKgDg / 100,
    ...decodeRobotFlags(flags),
    dock,
    follow,
    zone: zr > 0 ? { x: zx, z: zz, r: zr } : null
  };
}

const listOf = <T>(value: unknown, parse: (entry: unknown) => T | null): T[] =>
  Array.isArray(value) ? value.slice(0, MAX_ROWS).flatMap((entry: unknown) => parse(entry) ?? []) : [];
const upgOf = (value: unknown): number | null => (intIn(value, 0, 7) ? value : null);

function decodeAlert(value: unknown): RobotAlert | null {
  if (!Array.isArray(value) || value.length < 3) return null;
  const [id, alert, cmdBy]: unknown[] = value;
  const kind = isInt(alert) ? ALERTS[alert] : undefined;
  return intIn(id, 1, 15) && kind !== undefined && intIn(cmdBy, 0, 65535) ? { id, kind, cmdBy } : null;
}

/** `init_state.robots`; absent (pre-G server) or malformed = no robots, no upgrades. */
export function parseRobotInit(value: unknown): RobotInit {
  if (!isRecord(value)) return { rows: [], upg: 0 };
  return { rows: listOf(value.rows, decodeRobotRow), upg: upgOf(value.upg) ?? 0 };
}

export function parseRobotUpdate(value: unknown): RobotUpdate | null {
  if (!isRecord(value) || !isFiniteNumber(value.t)) return null;
  return { t: value.t, rows: listOf(value.r, decodeRobotRow), upg: upgOf(value.upg), alerts: listOf(value.alert, decodeAlert) };
}

// Acks (G.4). A missing / malformed ack is a silent refusal, as in C–F.
const UNKNOWN_REFUSAL = 'A szerver elutasította a műveletet.';
const MALFORMED: Refusal = { ok: false, error: UNKNOWN_REFUSAL, code: null };
function ack<T>(value: unknown, ok: (v: Readonly<Record<string, unknown>>) => T | null): T | Refusal {
  if (!isRecord(value) || typeof value.ok !== 'boolean') return MALFORMED;
  if (!value.ok) return { ok: false, error: isString(value.error) ? value.error : UNKNOWN_REFUSAL, code: isString(value.code) ? value.code : null };
  return ok(value) ?? MALFORMED;
}

/** `[day, manualKg, robotKg]` (120). */
export interface FleetDay {
  readonly day: number;
  readonly manualKg: number;
  readonly robotKg: number;
}

export type RobotAck = { readonly ok: true; readonly state: number } | Refusal;
/** Phase I adds the team's kg sold per class (null from an older server). */
export type FleetStatsAck = { readonly ok: true; readonly days: readonly FleetDay[]; readonly sold: SoldKg | null } | Refusal;

function decodeDay(value: unknown): FleetDay | null {
  if (!Array.isArray(value) || value.length < 3) return null;
  const [day, manualKg, robotKg]: unknown[] = value;
  return intIn(day, 0, 1e6) && isFiniteNumber(manualKg) && manualKg >= 0 && isFiniteNumber(robotKg) && robotKg >= 0 ? { day, manualKg, robotKg } : null;
}

export const parseRobotAck = (value: unknown): RobotAck => ack(value, (v) => (intIn(v.state, 0, ROBOT_STATES.length - 1) ? { ok: true, state: v.state } : null));
export const parseFleetStatsAck = (value: unknown): FleetStatsAck =>
  ack(value, (v) => (Array.isArray(v.days) ? { ok: true, days: listOf(v.days, decodeDay).slice(-10), sold: parseSold(v.sold) } : null));
