// Phase G client: row / update / ack guards, flags and state labels, the store, tablet rows, zone drag,
// the voice (subtitle always, speech in range / for the commander, no-API fallback), the E order, the
// Flotta bars, the shop offers and the renderer's draws.
import { describe, it, expect, vi } from 'vitest';
import { decodeRobotFlags, decodeRobotRow, parseFleetStatsAck, parseRobotAck, parseRobotInit, parseRobotUpdate, type Robot } from '../../../../../src/features/games/sweepers/robotTypes';
import { RobotStore } from '../../../../../src/features/games/sweepers/lib/robots/RobotStore';
import { dragZone, energyLabel, nearestFreeable, statBars, tabletRows, zoneCommand } from '../../../../../src/features/games/sweepers/lib/robots/fleet';
import { RobotVoice, VOICE_RANGE_M, type Speak } from '../../../../../src/features/games/sweepers/lib/robots/voice';
import { ROBOT_TYPES, ROBOT_UPGRADES, STATE_LABELS, VOICE_LINES, clampZoneR } from '../../../../../src/features/games/sweepers/lib/robots/tables';
import { RobotRenderer, ROBOT_DRAW_CALLS } from '../../../../../src/features/games/sweepers/lib/robots/RobotRenderer';
import { chooseInteraction } from '../../../../../src/features/games/sweepers/lib/logistics/interact';
import { teamOffers } from '../../../../../src/features/games/sweepers/components/ShopPanel';
import { paletteEntries } from '../../../../../src/features/games/sweepers/components/BuildPalette';
import { PHASE_G_DRAW_CALLS } from '../../../../../src/features/games/sweepers/lib/engine/SweepersGame';
import { STRUCT_TYPES, T_DOCK } from '../../../../../src/features/games/sweepers/lib/logistics/tables';
import { decodeStructRow } from '../../../../../src/features/games/sweepers/logisticsTypes';

// [id, type, xCm, zCm, rot16, state, energyPm, binKgDg, flags, dock, follow, zxM, zzM, zrM]
type Over = Partial<Record<'id' | 'type' | 'x' | 'z' | 'state' | 'energy' | 'bin' | 'flags' | 'dock' | 'follow' | 'zx' | 'zz' | 'zr', number>>;
const wire = (o: Over = {}): number[] =>
  [o.id ?? 1, o.type ?? 0, o.x ?? 100, o.z ?? -200, 16384, o.state ?? 0, o.energy ?? 1000, o.bin ?? 0, o.flags ?? 0, o.dock ?? 5, o.follow ?? 0, o.zx ?? 0, o.zz ?? 0, o.zr ?? 0];
const robot = (o: Over = {}): Robot => {
  const r = decodeRobotRow(wire(o));
  if (!r) throw new Error('row');
  return r;
};

describe('G.3 rows, G.5 updates and G.4 acks', () => {
  it('decodes a row: units, flags, zone', () => {
    expect(decodeRobotRow(wire({ type: 2, state: 2, energy: 730, bin: 12_345, flags: 4 | 128, zx: 20, zz: -30, zr: 40 }))).toEqual({
      id: 1, type: 2, x: 1, z: -2, rotY: Math.PI / 2, state: 2, energy: 0.73, binKg: 123.45,
      hazard: false, blocked: false, brushes: true, stuck: false, dead: false, noHopper: false, tether: false, onDock: true,
      dock: 5, follow: 0, zone: { x: 20, z: -30, r: 40 }
    });
    expect(robot().zone).toBeNull();
  });
  it('every flag bit decodes on its own', () => {
    const keys = ['hazard', 'blocked', 'brushes', 'stuck', 'dead', 'noHopper', 'tether', 'onDock'] as const;
    keys.forEach((k, bit) => {
      const f = decodeRobotFlags(1 << bit);
      expect(keys.filter((other) => f[other])).toEqual([k]);
    });
  });
  it('drops malformed rows', () => {
    expect(decodeRobotRow(wire({ id: 0 }))).toBeNull();
    expect(decodeRobotRow(wire({ id: 16 }))).toBeNull();
    expect(decodeRobotRow(wire({ type: 3 }))).toBeNull();
    expect(decodeRobotRow(wire({ state: 9 }))).toBeNull();
    expect(decodeRobotRow(wire({ energy: 1001 }))).toBeNull();
    expect(decodeRobotRow(wire({ flags: 256 }))).toBeNull();
    expect(decodeRobotRow(wire({ zr: -1 }))).toBeNull();
    expect(decodeRobotRow(wire().slice(0, 13))).toBeNull();
    expect(decodeRobotRow([1, 0, 0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0])).toBeNull();
  });
  it('init_state.robots and robot_update: absent = empty, bad entries dropped', () => {
    expect(parseRobotInit(undefined)).toEqual({ rows: [], upg: 0 });
    expect(parseRobotInit({ rows: [wire(), 'x', wire({ id: 2, type: 9 })], upg: 5 })).toMatchObject({ upg: 5, rows: [{ id: 1 }] });
    expect(parseRobotInit({ rows: [], upg: 8 }).upg).toBe(0);
    expect(parseRobotUpdate({ r: [] })).toBeNull();
    expect(parseRobotUpdate({ t: 3 })).toEqual({ t: 3, rows: [], upg: null, alerts: [] });
    const u = parseRobotUpdate({ t: 4, r: [wire(), [1]], upg: 3, alert: [[1, 0, 7], [1, 3, 0], [1, 4, 0], [0, 1, 0]] });
    expect(u?.rows).toHaveLength(1);
    expect(u?.upg).toBe(3);
    expect(u?.alerts).toEqual([{ id: 1, kind: 'binFull', cmdBy: 7 }, { id: 1, kind: 'zoneClean', cmdBy: 0 }]);
  });
  it('acks: state, days (last 10), refusals, malformed = silent refusal', () => {
    expect(parseRobotAck({ ok: true, state: 2 })).toEqual({ ok: true, state: 2 });
    expect(parseRobotAck({ ok: true, state: 9 })).toMatchObject({ ok: false, code: null });
    expect(parseRobotAck({ ok: false, error: 'Nincs ilyen robot.', code: 'SWEEPERS_REFUSED' })).toEqual({ ok: false, error: 'Nincs ilyen robot.', code: 'SWEEPERS_REFUSED' });
    const days = Array.from({ length: 12 }, (_, i) => [i + 1, i * 10, i]);
    const ack = parseFleetStatsAck({ ok: true, days: [...days, [1, -1, 0]] });
    expect(ack.ok && ack.days.map((d) => d.day)).toEqual([3, 4, 5, 6, 7, 8, 9, 10, 11, 12]);
    expect(parseFleetStatsAck({ ok: true }).ok).toBe(false);
  });
});

describe('RobotStore', () => {
  it('upg, alerts with rows, the blocked / unloading / noHopper / tether rising edges', () => {
    const s = new RobotStore();
    s.applyInit(parseRobotInit({ rows: [wire(), wire({ id: 2, type: 1, follow: 4 })], upg: 1 }), 0);
    expect(s.upg).toBe(1);
    expect(s.countOf(0)).toBe(1);
    expect([...s.usedDocks]).toEqual([5]);
    const u = (rows: number[][], alert: number[][] = []) => {
      const p = parseRobotUpdate({ t: 100, r: rows, alert, upg: 4 });
      if (!p) throw new Error('update');
      return s.applyUpdate(p);
    };
    const e1 = u([wire({ flags: 2, state: 4 }), wire({ id: 2, type: 1, follow: 4, flags: 64 })], [[1, 1, 0], [9, 0, 0]]);
    expect(e1.blocked.map((r) => r.id)).toEqual([1]);
    expect(e1.unloading.map((r) => r.id)).toEqual([1]);
    expect(e1.tether.map((r) => r.id)).toEqual([2]);
    expect(e1.alerts.map((a) => [a.id, a.kind])).toEqual([[1, 'jammed']]);
    expect(s.upg).toBe(4);
    const e2 = u([wire({ flags: 2 | 32, state: 4 })]);
    expect(e2.blocked).toEqual([]);
    expect(e2.unloading).toEqual([]);
    expect(e2.noHopper.map((r) => r.id)).toEqual([1]);
    expect(s.pose(1, 100)).toMatchObject({ x: 1, z: -2 });
    expect(s.pose(7, 100)).toBeNull();
  });
});

describe('Géppark tablet (115)', () => {
  it('rows: state label, energy (% or L), bin %, GPS with district, buttons per type', () => {
    const rows = tabletRows([robot({ id: 2, type: 2, state: 2, energy: 500, bin: 20_000 }), robot({ state: 6, flags: 1 }), robot({ id: 3, type: 1, state: 7 })], (x) => (x > 0 ? 'Avas' : null));
    expect(rows.map((r) => [r.id, r.name, r.state, r.energy, r.binPct, r.gps, r.dispatch, r.follow, r.zone, r.alarm])).toEqual([
      [1, 'Robotseprű Béla #1', 'Beragadt!', '100 %', 0, '1, -2 · Avas', true, false, false, true],
      [2, 'Ipari Utcaseprő Rómeó #2', 'Takarít', '10,0 L', 50, '1, -2 · Avas', true, false, true, false],
      [3, 'Autonóm Talicska Józsi #3', 'Követ', '100 %', 0, '1, -2 · Avas', false, true, false, false]
    ]);
    expect(tabletRows([robot({ flags: 16 })], () => null)[0]).toMatchObject({ state: 'Lemerült', alarm: true, gps: '1, -2 · városon kívül' });
    expect(STATE_LABELS).toHaveLength(9);
    expect(energyLabel({ type: 0, energy: 0.155 })).toBe('16 %');
  });
  it('the zone drag clamps the radius to 5..100 m and sends dispatch', () => {
    expect(dragZone({ x: 10.4, z: -3.6 }, { x: 11, z: -3.6 })).toEqual({ x: 10, z: -4, r: 5 });
    expect(dragZone({ x: 0, z: 0 }, { x: 300, z: 400 }).r).toBe(100);
    expect(zoneCommand(3, { x: 0, z: 0 }, { x: 30, z: 40 })).toEqual({ id: 3, cmd: 'dispatch', zone: { x: 0, z: 0, r: 50 } });
    expect([clampZoneR(4.4), clampZoneR(57.6), clampZoneR(101)]).toEqual([5, 58, 100]);
  });
});

describe('robot voice (116)', () => {
  const setup = (speak: boolean) => {
    const subs: string[] = [];
    const said: Array<{ text: string; done: () => void }> = [];
    const fn: Speak = (text, done) => said.push({ text, done });
    return { subs, said, voice: new RobotVoice((t) => subs.push(t), speak ? fn : null) };
  };
  const at = (kind: 'binFull' | 'jammed' | 'lowEnergy' | 'zoneClean', x: number, cmdBy = 0) => ({ kind, x, z: 0, cmdBy });
  it('subtitle always; speech only within 60 m or for the commander; one at a time, ≤ 2 queued', () => {
    const { subs, said, voice } = setup(true);
    voice.alert(at('binFull', VOICE_RANGE_M + 1), { x: 0, z: 0 }, 5);
    expect(subs).toEqual([VOICE_LINES.binFull]);
    expect(said).toEqual([]);
    voice.alert(at('jammed', VOICE_RANGE_M + 1, 5), { x: 0, z: 0 }, 5);
    voice.alert(at('lowEnergy', 10), { x: 0, z: 0 }, 5);
    voice.alert(at('zoneClean', 10), { x: 0, z: 0 }, 5);
    voice.alert(at('binFull', 10), { x: 0, z: 0 }, 5); // queue full: dropped
    expect(subs).toHaveLength(5);
    expect(said.map((s) => s.text)).toEqual([VOICE_LINES.jammed]);
    said[0]?.done();
    said[0]?.done(); // onend + onerror: counted once
    expect(said.map((s) => s.text)).toEqual([VOICE_LINES.jammed, VOICE_LINES.lowEnergy]);
    said[1]?.done();
    said[2]?.done();
    expect(said.map((s) => s.text)).toEqual([VOICE_LINES.jammed, VOICE_LINES.lowEnergy, VOICE_LINES.zoneClean]);
  });
  it('a line whose onend never fires is released by the watchdog', () => {
    vi.useFakeTimers();
    try {
      const said: string[] = [];
      const voice = new RobotVoice(() => undefined, (text) => void said.push(text)); // never calls done
      voice.alert(at('jammed', 0), { x: 0, z: 0 }, null);
      voice.alert(at('binFull', 0), { x: 0, z: 0 }, null);
      expect(said).toHaveLength(1);
      vi.advanceTimersByTime(8000);
      expect(said).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });
  it('without speechSynthesis only the subtitle shows', () => {
    const { subs, said, voice } = setup(false);
    voice.alert(at('jammed', 0), { x: 0, z: 0 }, null);
    expect(subs).toEqual([VOICE_LINES.jammed]);
    expect(said).toEqual([]);
  });
});

describe('E order, Flotta bars, shop, dock and draws', () => {
  it('free comes first in the E order; nearestFreeable needs jam / stuck / dead within r + 1.5 m', () => {
    const base = { jam: { id: 9, d: 1 }, broom: true, bag: { id: 3, d: 1 }, craneD: 0, officeD: 0, kiosk: true };
    expect(chooseInteraction({ ...base, free: 2 })).toEqual({ kind: 'free', id: 2 });
    expect(chooseInteraction({ ...base, free: null })).toEqual({ kind: 'clearJam', id: 9 });
    const rows = [robot({ state: 6, x: 180 }), robot({ id: 2, state: 6, flags: 8, x: 150 }), robot({ id: 3, state: 2, x: 0 })];
    expect(nearestFreeable(rows, 0, -2)).toBe(2); // Béla r 0.35 + 1.5: 1.5 m away is in reach, 1.8 m is not
    expect(nearestFreeable(rows, -1, -2)).toBeNull();
    // the server frees only state 6: a dead robot parked on its dock (state 5) must not steal E
    expect(nearestFreeable([robot({ id: 4, state: 5, flags: 16 | 128, x: 150 })], 0, -2)).toBeNull();
  });
  it('the 10-day bars: day labels, heights relative to the largest value', () => {
    expect(statBars([{ day: 3, manualKg: 50, robotKg: 200 }, { day: 4, manualKg: 0, robotKg: 0 }])).toEqual([
      { label: '3. nap', manualKg: 50, robotKg: 200, manualPct: 25, robotPct: 100 },
      { label: '4. nap', manualKg: 0, robotKg: 0, manualPct: 0, robotPct: 0 }
    ]);
    expect(statBars([])).toEqual([]);
  });
  it('team shop: robots by cap and free dock, upgrades once each', () => {
    const offers = teamOffers({ funds: 100_000, bp: 0, dieselL: 0, unlocked: [0], robots: { counts: [2, 0, 0], freeDocks: 1, upg: 2 } });
    const pick = (key: string) => offers.find((o) => o.key === key);
    expect(pick('robot.0')).toMatchObject({ blocked: 'Megtelt', buy: { item: 'robot', tier: 0 } });
    expect(pick('robot.1')).toMatchObject({ blocked: null, price: 95_000, buy: { item: 'robot', tier: 1 } });
    expect(pick('robot.2')?.blocked).toBe('Nincs elég pénz a csapatkasszában');
    expect(pick('robotUpg.1')).toMatchObject({ blocked: 'Megvan', buy: null });
    expect(pick('robotUpg.0')).toMatchObject({ blocked: null, price: ROBOT_UPGRADES[0]?.cost, buy: { item: 'robotUpg', tier: 0 } });
    const noDock = teamOffers({ funds: 1e6, bp: 0, dieselL: 0, unlocked: [0], robots: { counts: [0, 0, 0], freeDocks: 0, upg: 0 } });
    expect(noDock.find((o) => o.key === 'robot.0')?.blocked).toBe('Nincs szabad dokkoló');
  });
  it('the dock is structure 19 (3×3, lvl 0, no ports, no collider) in the palette and the guard', () => {
    expect(T_DOCK).toBe(19);
    expect(STRUCT_TYPES[T_DOCK]).toMatchObject({ key: 'dock', name: 'Robotdokkoló', w: 3, d: 3, lvlMin: 0, lvlMax: 0, ins: [], outs: [], collider: null });
    expect(paletteEntries(0).at(-1)).toEqual({ key: 'dock', label: 'Robotdokkoló', locked: false });
    expect(decodeStructRow([5, 19, 0, 0, 0, 0, 0, 0])).toMatchObject({ type: 19 });
  });
  it('renderer: 4 draws (3 bodies + parts), instances within capacity, brushes and bag stack as parts', () => {
    expect(ROBOT_DRAW_CALLS).toBe(4);
    expect(PHASE_G_DRAW_CALLS).toBe(4);
    const r = new RobotRenderer();
    const poses = [robot({ flags: 4 }), robot({ id: 2, type: 1, bin: 4100 }), robot({ id: 3, type: 2, flags: 1 })].map((row) => ({ row, x: row.x, y: 0, z: row.z, rotY: 0 }));
    r.update(poses, 0.1);
    expect(r.bodies.map((m) => m.count)).toEqual([1, 1, 1]);
    // Béla: 2 brushes + beacon; Józsi: 3 bag pucks (41 kg) + beacon; Rómeó: 2 brushes + hazard blink
    expect(r.parts.count).toBe(3 + 4 + 3);
    r.update(Array.from({ length: 5 }, (_, i) => ({ row: robot({ id: i + 1 }), x: 0, y: 0, z: 0, rotY: 0 })), 0);
    expect(r.bodies[0]?.count).toBe(ROBOT_TYPES[0]?.cap);
    r.dispose();
  });
});
