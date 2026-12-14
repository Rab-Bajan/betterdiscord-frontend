// The G tables, flags and payloads against the real backend output of Phase G (a byte-identical copy of
// .omc/handoffs/sweepers-g-robot-fixture.json; regenerate there with scripts/buildSweepersRobotFixture.mjs).
import { describe, it, expect } from 'vitest';
import rawText from '../../../../fixtures/sweepers-g-robot-fixture.json?raw';
import { isRecord } from '../../../../../src/shared/lib/guards';
import { ALERTS, DOCK, ROBOT, ROBOT_FLAGS, ROBOT_STATES, ROBOT_TYPES, ROBOT_UPGRADES, VOICE_LINES } from '../../../../../src/features/games/sweepers/lib/robots/tables';
import { ROOM_CAPS, STRUCT_TYPES, T_DOCK } from '../../../../../src/features/games/sweepers/lib/logistics/tables';
import { BUILD_LIMIT_WHAT, SWEEPERS_ERRORS } from '../../../../../src/features/games/sweepers/errors';
import { decodeRobotFlags, decodeRobotRow, parseFleetStatsAck, parseRobotAck, parseRobotInit, parseRobotUpdate, type RobotUpdate } from '../../../../../src/features/games/sweepers/robotTypes';
import { RobotStore } from '../../../../../src/features/games/sweepers/lib/robots/RobotStore';
import { statBars, tabletRows } from '../../../../../src/features/games/sweepers/lib/robots/fleet';
import { isToastable, parseBuyAck } from '../../../../../src/features/games/sweepers/debrisTypes';
import { parseOkAck, parsePlaceAck, parseStructureSpawned } from '../../../../../src/features/games/sweepers/logisticsTypes';

const RAW: unknown = JSON.parse(rawText);
const rec = (value: unknown, name: string): Readonly<Record<string, unknown>> => {
  if (!isRecord(value)) throw new Error(`fixture has no ${name}`);
  return value;
};
const arr = (value: unknown): unknown[] => (Array.isArray(value) ? value : []);
const root = rec(RAW, 'root');
const tables = rec(root.tables, 'tables');
const update = (value: unknown): RobotUpdate => {
  const u = parseRobotUpdate(value);
  if (!u) throw new Error('robot_update did not parse');
  return u;
};

describe('Phase G backend fixture: tables (G.1)', () => {
  it('robot types: every column', () => {
    expect(arr(tables.robotTypes).map((v, i) => {
      const r = rec(v, 'robotType');
      expect(r.type).toBe(i);
      const brush = isRecord(r.brush) ? r.brush : null;
      return {
        key: r.key, name: r.name, binKg: r.binKg, bags: r.bags, energy: r.energy, unit: r.activeMin === null ? 'L' : 'Wh', activeMin: r.activeMin,
        mps: r.mps, r: r.r, brushW: brush ? brush.widthM : null, eff: brush ? brush.eff : 0, cap: r.cap, cost: r.priceFt
      };
    })).toEqual(ROBOT_TYPES);
    expect(arr(rec(tables.shop, 'shop').robot).map((s) => {
      const r = rec(s, 'offer');
      return [r.item, r.tier, r.ft, r.name, r.cap];
    })).toEqual(ROBOT_TYPES.map((t, i) => ['robot', i, t.cost, t.name, t.cap]));
  });
  it('states, flags, alerts, voice keys and upgrades', () => {
    expect(tables.states).toEqual([...ROBOT_STATES]);
    expect(tables.flags).toEqual(ROBOT_FLAGS);
    expect(tables.alerts).toEqual([...ALERTS]);
    expect(tables.voiceLineKeys).toEqual(Object.keys(VOICE_LINES));
    expect(arr(tables.upgrades).map((u) => {
      const r = rec(u, 'upgrade');
      return [r.item, r.tier, r.bit, r.name, r.ft];
    })).toEqual(ROBOT_UPGRADES.map((u, i) => ['robotUpg', i, 1 << i, u.name, u.cost]));
    expect(tables.wideBrushM).toBe(ROBOT.wideBrushM);
    for (const [k, bit] of Object.entries(ROBOT_FLAGS)) expect(decodeRobotFlags(bit)).toMatchObject({ [k]: true });
  });
  it('the dock: structure 19, cap, cap name, funnel', () => {
    const d = rec(tables.dock, 'dock');
    const t = STRUCT_TYPES[T_DOCK];
    expect({ type: d.type, key: d.key, name: d.name, family: d.family, w: d.w, d: d.d, lvlMin: d.lvlMin, lvlMax: d.lvlMax, ins: d.ins, outs: d.outs, len: d.len, collider: rec(d.collider, 'collider').kind })
      .toEqual({ type: T_DOCK, key: t?.key, name: t?.name, family: t?.family, w: t?.w, d: t?.d, lvlMin: t?.lvlMin, lvlMax: t?.lvlMax, ins: t?.ins, outs: t?.outs, len: t?.len ?? 0, collider: 'none' });
    expect(t?.collider).toBeNull();
    expect([d.type, d.cap, d.capName, d.funnel]).toEqual([DOCK.type, ROOM_CAPS.docks, BUILD_LIMIT_WHAT.docks, [DOCK.funnel.x, DOCK.funnel.z]]);
  });
  it('rules constants the client uses', () => {
    const c = rec(tables.constants, 'constants');
    expect([c.returnAt, c.lowEnergy, c.commandEnergy, c.zoneMinM, c.zoneMaxM, c.corridorM, c.denseKgM2, c.floorKgM2, c.jamChance, c.avoidM, c.reachExtraM])
      .toEqual([ROBOT.returnPct, ROBOT.homePct, ROBOT.commandPct, ROBOT.zoneMinM, ROBOT.zoneMaxM, ROBOT.corridorM, ROBOT.denseKgM2, ROBOT.cleanKgM2, ROBOT.jamChance, ROBOT.avoidM, ROBOT.reachPadM]);
    expect([c.noProgressM, c.noProgressMs, c.maxSkips, c.waypointM, c.unloadMs, c.chargeW, c.belaAreaM, c.followM, c.tetherM, c.pickupM, c.dieselTransitLPerKm, c.dieselSweepLPerKm])
      .toEqual([ROBOT.noProgressM, ROBOT.noProgressMs, ROBOT.skipsToStuck, ROBOT.waypointM, ROBOT.unloadMs, ROBOT.chargeW, ROBOT.belaAreaM, ROBOT.followM, ROBOT.tetherM, ROBOT.bagPickM, ROBOT.transitLPerKm, ROBOT.sweepLPerKm]);
  });
  it('the G.8 texts are the server texts', () => {
    expect(tables.errors).toEqual(Object.fromEntries(Object.keys(rec(tables.errors, 'errors')).map((k) => [k, (SWEEPERS_ERRORS as Readonly<Record<string, string>>)[k]])));
  });
});

describe('Phase G backend fixture: events (G.4/G.5)', () => {
  it('init_state.robots, every state / flag / alert sample and the loose rows parse with nothing dropped', () => {
    const init = parseRobotInit(rec(root.initState, 'initState').robots);
    expect(init.rows.map((r) => [r.id, r.type, r.onDock])).toEqual([[1, 0, true], [2, 2, true], [3, 1, true], [4, 0, true]]);
    const ru = rec(root.robotUpdate, 'robotUpdate');
    expect(update(ru.bought).rows).toHaveLength(arr(rec(ru.bought, 'bought').r).length);
    expect(update(ru.upg).upg).toBe(rec(ru.upg, 'upg').upg);
    for (const [name, sample] of Object.entries(rec(ru.states, 'states'))) {
      const u = update(sample);
      expect(u.rows.length).toBe(arr(rec(sample, name).r).length);
      expect(u.rows.some((r) => ROBOT_STATES[r.state] === name)).toBe(true);
    }
    for (const [name, sample] of Object.entries(rec(ru.flags, 'flags'))) expect(update(sample).rows.some((r) => r[name as keyof typeof ROBOT_FLAGS])).toBe(true);
    for (const [name, sample] of Object.entries(rec(ru.alerts, 'alerts'))) expect(update(sample).alerts.map((a) => a.kind)).toContain(name);
    for (const row of Object.values(rec(root.rows, 'rows'))) expect(decodeRobotRow(row)).not.toBeNull();
    const dead = update(rec(ru.flags, 'flags').dead).rows[0];
    expect(dead && tabletRows([dead], () => null)[0]).toMatchObject({ state: 'Lemerült', alarm: true, energy: '0 %' });
    expect(parseStructureSpawned(rec(root.structureSpawned, 'spawned').dock)?.row).toMatchObject({ type: T_DOCK });
  });
  it('the Béla / Rómeó / Józsi traces decode tick by tick and replay through the store', () => {
    const traces = rec(root.traces, 'traces');
    for (const name of ['bela', 'romeo', 'jozsi']) {
      const store = new RobotStore();
      const ticks = arr(rec(traces[name], name).ticks).map((t) => rec(t, 'tick'));
      expect(ticks.length).toBeGreaterThan(0);
      ticks.forEach((t, i) => {
        expect(decodeRobotRow(t.row)).not.toBeNull();
        store.applyUpdate(update({ t: i * 84, r: [t.row] }));
      });
      expect(store.rows.size).toBe(1);
    }
    const romeo = arr(rec(traces.romeo, 'romeo').ticks).map((t) => decodeRobotRow(rec(t, 'tick').row)?.state);
    for (const s of [1, 3, 4, 5]) expect(romeo).toContain(s);
    const jozsi = arr(rec(traces.jozsi, 'jozsi').ticks).map((t) => decodeRobotRow(rec(t, 'tick').row));
    expect(jozsi.some((r) => r?.state === 7)).toBe(true);
    expect(jozsi.some((r) => r?.tether)).toBe(true);
  });
  it('every ack parses with its guard; fleet_stats feeds the bars', () => {
    const a = rec(root.acks, 'acks');
    expect(parsePlaceAck(rec(a.place_structure, 'place').dock).ok).toBe(true);
    const buy = rec(a.buy_upgrade, 'buy');
    expect(parseBuyAck(buy.robot)).toEqual({ ok: true, cash: 2000, teamFunds: 9_955_000 });
    expect(parseBuyAck(buy.robotUpg).ok).toBe(true);
    const states = (o: unknown): Record<string, unknown> => Object.fromEntries(Object.entries(rec(o, 'acks')).map(([k, v]) => {
      const ack = parseRobotAck(v);
      return [k, ack.ok ? ack.state : null];
    }));
    expect(states(a.robot_command)).toEqual({ recallAtHome: 0, dispatchBela: 2, dispatchRomeo: 1, dispatchClean: 8, follow: 7, recall: 8 });
    expect(states(a.robot_action)).toEqual({ freeJam: 2, freeDead: 4, freeStuck: 5 }); // a dead robot with a load goes home unloading
    const fleet = parseFleetStatsAck(a.fleet_stats);
    if (!fleet.ok) throw new Error('fleet_stats');
    expect(statBars(fleet.days)).toEqual([{ label: '1. nap', manualKg: 0, robotKg: 17.33, manualPct: 0, robotPct: 100 }]);
  });
  it('every refusal: the server text (G.8 where the key is ours), toastable', () => {
    const texts: Readonly<Record<string, string>> = SWEEPERS_ERRORS;
    let n = 0;
    for (const [event, byReason] of Object.entries(rec(root.refusals, 'refusals'))) {
      for (const [reason, raw] of Object.entries(rec(byReason, event))) {
        const ack = parseOkAck(raw);
        if (ack.ok) throw new Error(`${event}.${reason} is not a refusal`);
        n += 1;
        const own = texts[reason];
        if (own !== undefined && !own.includes('{')) expect(ack.error).toBe(own);
        expect(isToastable(ack, false)).toBe(true);
        if (reason.startsWith('validation')) expect(ack.code).toBe('VALIDATION_ERROR');
      }
    }
    expect(n).toBeGreaterThanOrEqual(24);
  });
});
