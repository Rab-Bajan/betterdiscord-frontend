// A Géppark tablet (115) és a Flotta grafikon (120) tiszta logikája: sorok, kiszabadítható robot (E),
// a zóna húzása a térképen és a 10 napos oszlopok. Three nélkül.
import { ROBOT, ROBOT_TYPES, STATE_LABELS, S_JAMMED, T_JOZSI, T_ROMEO, clampZoneR } from './tables';
import type { FleetDay, Robot } from '../../robotTypes';
import type { RobotCommandPayload } from '../net/SweepersNet';

export interface TabletRow {
  readonly id: number;
  readonly name: string;
  readonly state: string;
  /** `73 %` (battery) or `14,6 L` (Rómeó). */
  readonly energy: string;
  readonly binPct: number;
  readonly gps: string;
  readonly dock: number;
  /** Which buttons apply (G.4: dispatch Béla / Rómeó, follow Józsi; recall always). */
  readonly dispatch: boolean;
  readonly follow: boolean;
  /** Rómeó: Kiküldés arms the zone drag on the map. */
  readonly zone: boolean;
  readonly alarm: boolean;
}

const L_FORMAT = new Intl.NumberFormat('hu-HU', { maximumFractionDigits: 1, minimumFractionDigits: 1 });

export const robotName = (r: Pick<Robot, 'id' | 'type'>): string => `${ROBOT_TYPES[r.type]?.name ?? 'Robot'} #${r.id}`;

export function energyLabel(r: Pick<Robot, 'type' | 'energy'>): string {
  const t = ROBOT_TYPES[r.type];
  return t?.unit === 'L' ? `${L_FORMAT.format(r.energy * t.energy)} L` : `${Math.round(r.energy * 100)} %`;
}

/** One tablet row per robot, by id; `district` names the district at a point (null: outside). */
export function tabletRows(rows: Iterable<Robot>, district: (x: number, z: number) => string | null): TabletRow[] {
  return [...rows].sort((a, b) => a.id - b.id).map((r) => {
    const t = ROBOT_TYPES[r.type];
    const label = r.dead ? 'Lemerült' : r.stuck ? 'Elakadt' : STATE_LABELS[r.state] ?? '?';
    return {
      id: r.id,
      name: robotName(r),
      state: label,
      energy: energyLabel(r),
      binPct: t ? Math.min(100, Math.round((r.binKg / t.binKg) * 100)) : 0,
      gps: `${r.x.toFixed(0)}, ${r.z.toFixed(0)} · ${district(r.x, r.z) ?? 'városon kívül'}`,
      dock: r.dock,
      dispatch: r.type !== T_JOZSI,
      follow: r.type === T_JOZSI,
      zone: r.type === T_ROMEO,
      alarm: r.state === S_JAMMED || r.stuck || r.dead
    };
  });
}

/** Needs `robot_action free` (114): the server accepts it only in state 6 (jam, stuck or dead in the field). */
export const needsFree = (r: Robot): boolean => r.state === S_JAMMED;

/** The nearest robot to free within reach (r + 1.5 m), or null. */
export function nearestFreeable(rows: Iterable<Robot>, x: number, z: number): number | null {
  let best: { id: number; d: number } | null = null;
  for (const r of rows) {
    if (!needsFree(r)) continue;
    const d = Math.hypot(r.x - x, r.z - z);
    if (d > (ROBOT_TYPES[r.type]?.r ?? 0.5) + ROBOT.reachPadM) continue;
    if (!best || d < best.d) best = { id: r.id, d };
  }
  return best?.id ?? null;
}

/** Zone from a drag on the map (press = centre, drag = radius), world metres; radius clamped 5..100. */
export function dragZone(press: { readonly x: number; readonly z: number }, at: { readonly x: number; readonly z: number }): { x: number; z: number; r: number } {
  return { x: Math.round(press.x), z: Math.round(press.z), r: clampZoneR(Math.hypot(at.x - press.x, at.z - press.z)) };
}

/** Only Rómeó needs a zone to be dispatched (G.4). */
export const needsZone = (type: number): boolean => type === T_ROMEO;

/** The `dispatch` a finished drag sends (G.7). */
export const zoneCommand = (id: number, press: { readonly x: number; readonly z: number }, at: { readonly x: number; readonly z: number }): RobotCommandPayload =>
  ({ id, cmd: 'dispatch', zone: dragZone(press, at) });

export interface StatBar {
  readonly label: string;
  readonly manualKg: number;
  readonly robotKg: number;
  /** Bar heights 0..100 % of the largest value. */
  readonly manualPct: number;
  readonly robotPct: number;
}

/** The 10-day grouped bars (120): `{n}. nap`, Kézi vs Robot. */
export function statBars(days: readonly FleetDay[]): StatBar[] {
  const last = days.slice(-10);
  const max = Math.max(1, ...last.flatMap((d) => [d.manualKg, d.robotKg]));
  return last.map((d) => ({
    label: `${d.day}. nap`,
    manualKg: d.manualKg,
    robotKg: d.robotKg,
    manualPct: Math.round((d.manualKg / max) * 1000) / 10,
    robotPct: Math.round((d.robotKg / max) * 1000) / 10
  }));
}
