// @vitest-environment jsdom
// Smoke test of the real SweepersRenderer + SweepersGame frame loop on a stub WebGL2 context: three r170
// renders the real city (every shadow map, night lamps) through the same calls a browser makes.
import { describe, it, expect, beforeEach, afterEach, vi } from 'vitest';
import * as THREE from 'three';
import { SweepersGame, type SweepersDebugStats, type SweepersGameCallbacks, type SweepersHud } from '../../../../../src/features/games/sweepers/lib/engine/SweepersGame';
import type { PlayerInputPayload } from '../../../../../src/features/games/sweepers/lib/net/SweepersNet';
import { DRAW_CALL_LIMIT } from '../../../../../src/features/games/sweepers/lib/world/drawPlan';
import { districtAt, worldToHex } from '../../../../../src/features/games/sweepers/lib/world/hexGrid';
import { AsphaltCleaningShader } from '../../../../../src/features/games/sweepers/lib/world/AsphaltCleaningShader';
import { KOFOLA_SPRINT } from '../../../../../src/features/games/sweepers/lib/tools/catalog';
import type { InitState } from '../../../../../src/features/games/sweepers/types';
import { installStubWebGl, type StubDom } from './stubWebGl';
import { realInit } from './fixtures';
import type { ActionAck, SweepAck } from '../../../../../src/features/games/sweepers/debrisTypes';
import { DEFAULT_PERSONAL, parseChunkUpdate } from '../../../../../src/features/games/sweepers/debrisTypes';
import type { PlayerActionPayload, SweepHitPayload } from '../../../../../src/features/games/sweepers/lib/net/SweepersNet';
import { chunkIdAt } from '../../../../../src/features/games/sweepers/lib/debris/tables';
import { loadEntry, uniformCells } from './debrisHelpers';
import type { VehicleActionPayload, VehicleDrivePayload } from '../../../../../src/features/games/sweepers/lib/net/SweepersNet';
import type { SweepersFleetHud, SweepersSecurityHud, SweepersVehicleHud } from '../../../../../src/features/games/sweepers/lib/engine/SweepersGame';
import { DEFAULT_SECURITY, type RoomSecurityPayload } from '../../../../../src/features/games/sweepers/coopTypes';
import { SWEEPERS_ERRORS } from '../../../../../src/features/games/sweepers/errors';
import { IGNITION_PROMPT } from '../../../../../src/features/games/sweepers/lib/vehicles/dash';
import { parseRobotInit, parseRobotUpdate, type RobotAck } from '../../../../../src/features/games/sweepers/robotTypes';
import { parseVehicleList, parseVehicleUpdate, type EnterAck } from '../../../../../src/features/games/sweepers/vehicleTypes';

interface Harness {
  readonly game: SweepersGame;
  readonly sent: PlayerInputPayload[];
  readonly debug: SweepersDebugStats[];
  readonly huds: SweepersHud[];
  readonly sweeps: Array<{ hit: SweepHitPayload; onAck: (ack: SweepAck) => void }>;
  readonly actions: Array<{ action: PlayerActionPayload; onAck: (ack: ActionAck) => void }>;
  readonly toasts: string[];
  readonly drives: VehicleDrivePayload[];
  readonly enters: Array<{ id: number; seat: number; onAck: (ack: EnterAck) => void }>;
  readonly vehicleActions: Array<{ action: VehicleActionPayload; onAck: (ack: unknown) => void }>;
  readonly vehicleHuds: SweepersVehicleHud[];
  readonly frees: Array<{ id: number; onAck: (ack: RobotAck) => void }>;
  readonly fleets: SweepersFleetHud[];
  readonly subtitles: string[];
  readonly panels: string[];
  readonly shouts: number[];
  readonly wheels: (number | null)[];
  readonly securities: SweepersSecurityHud[];
  readonly celebrations: number[];
  readonly floats: Array<{ target: string; delta: number }>;
  readonly securityReqs: RoomSecurityPayload[];
  canSend: boolean;
}

let dom: StubDom;
let harness: Harness | null = null;

const start = (): Harness => {
  const mount = document.createElement('div');
  document.body.appendChild(mount);
  const h: Omit<Harness, 'game'> = { sent: [], debug: [], huds: [], sweeps: [], actions: [], toasts: [], drives: [], enters: [], vehicleActions: [], vehicleHuds: [], frees: [], fleets: [], subtitles: [], panels: [], shouts: [], wheels: [], securities: [], celebrations: [], floats: [], securityReqs: [], canSend: true };
  const callbacks: SweepersGameCallbacks = {
    onReady: () => undefined,
    onHud: (hud) => h.huds.push(hud),
    onDebug: (stats) => h.debug.push(stats),
    onRadar: () => undefined,
    onLockChange: () => undefined,
    onAction: () => undefined,
    canSend: () => h.canSend,
    sendInput: (input) => h.sent.push(input),
    sendSweep: (hit, onAck) => {
      h.sweeps.push({ hit, onAck });
      return h.canSend;
    },
    sendAction: (action, onAck) => {
      h.actions.push({ action, onAck });
      return h.canSend;
    },
    onPlayer: () => undefined,
    onToast: (text) => h.toasts.push(text),
    tieBag: () => false,
    placeStructure: () => false,
    deleteStructure: () => false,
    logisticsAction: () => false,
    onPanel: (p) => h.panels.push(p),
    onBuild: () => undefined,
    onReceipt: () => undefined,
    sendDrive: (drive) => h.drives.push(drive),
    vehicleEnter: (id, seat, onAck) => {
      h.enters.push({ id, seat, onAck });
      return true;
    },
    vehicleAction: (action, parse, onAck) => {
      h.vehicleActions.push({ action, onAck: (raw) => onAck(parse(raw)) });
      return true;
    },
    onVehicle: (hud) => h.vehicleHuds.push(hud),
    robotCommand: () => true,
    robotFree: (id, onAck) => {
      h.frees.push({ id, onAck });
      return true;
    },
    fleetStats: () => true,
    onFleet: (hud) => h.fleets.push(hud),
    onSubtitle: (text) => h.subtitles.push(text),
    sendShout: (line) => {
      h.shouts.push(line);
      return true;
    },
    onWheel: (state) => h.wheels.push(state === null ? null : state.sector),
    roomSecurity: (req) => {
      h.securityReqs.push(req);
      return true;
    },
    onSecurity: (s) => h.securities.push(s),
    onCelebration: (ev) => h.celebrations.push(ev.district),
    onFloat: (target, delta) => h.floats.push({ target, delta })
  };
  const game = new SweepersGame(mount, callbacks);
  const out: Harness = Object.assign(h, { game });
  harness = out;
  return out;
};

/** The real fixture init at night (lamps on, both lamp shadow maps render), self at (x, z). */
const nightInit = (x?: number, z?: number): InitState => {
  const init = realInit();
  const players = init.players.map((p) => (p.id === init.selfId && x !== undefined && z !== undefined ? { ...p, x, z } : p));
  return { ...init, players, clock: { ...init.clock, timeMs: init.clock.daylightMs + 60_000 } };
};

const lockPointer = (): void => {
  const canvas = document.querySelector('canvas');
  Object.defineProperty(document, 'pointerLockElement', { configurable: true, get: () => canvas });
  // jsdom has no pointer lock; unlocking on dispose releases it
  Object.defineProperty(document, 'exitPointerLock', { configurable: true, writable: true, value: () => undefined });
  document.dispatchEvent(new Event('pointerlockchange'));
};

beforeEach(() => {
  dom = installStubWebGl();
});

afterEach(() => {
  harness?.game.dispose();
  harness = null;
  Reflect.deleteProperty(document, 'pointerLockElement');
  Reflect.deleteProperty(document, 'exitPointerLock');
  dom.restore();
  vi.restoreAllMocks();
  vi.useRealTimers();
});

const DEBRIS = { gen: 1, origin: -256, chunkM: 8, cellM: 0.5, n: 64, loadM: 48 };

const key = (code: string): void => {
  window.dispatchEvent(new KeyboardEvent('keydown', { code }));
  window.dispatchEvent(new KeyboardEvent('keyup', { code }));
};

describe('SweepersGame frame loop on a stub WebGL2 context', () => {
  it('renders the real city at night for several frames without throwing, within the draw budget', () => {
    const h = start();
    h.game.applyInit(nightInit());
    for (let i = 0; i < 20; i++) expect(() => dom.frame(30)).not.toThrow();
    // the loop is still alive (a throw in the animation callback stops setAnimationLoop for good)
    const before = h.debug.length;
    for (let i = 0; i < 20; i++) dom.frame(30);
    expect(h.debug.length).toBeGreaterThan(before);
    const last = h.debug.at(-1);
    if (!last) throw new Error('no debug stats');
    // the counter covers the shadow passes too: sun + spot + flood maps each draw the casters
    expect(last.drawCalls).toBeGreaterThan(0);
    expect(last.drawCalls).toBeLessThanOrEqual(DRAW_CALL_LIMIT);
    expect(h.sent.length).toBeGreaterThan(0); // keepalive inputs flow
  });

  it('moves the path origin to every sent pose while walking, and drops it while it cannot send', () => {
    const h = start();
    const init = nightInit();
    h.game.applyInit(init);
    const self = init.players.find((p) => p.id === init.selfId);
    if (!self) throw new Error('no self');
    expect(h.game.pathOrigin).toEqual({ x: self.x, z: self.z });
    lockPointer();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
    for (let i = 0; i < 30; i++) dom.frame(20);
    const last = h.sent.at(-1);
    if (!last) throw new Error('nothing sent');
    expect(Math.hypot(last.x - self.x, last.z - self.z)).toBeGreaterThan(1); // really walked
    expect(h.game.pathOrigin).toEqual({ x: last.x, z: last.z });
    // offline: no stale path check (LOW-11); the next init_state re-anchors at the spawn
    h.canSend = false;
    dom.frame(20);
    expect(h.game.pathOrigin).toBeNull();
    h.canSend = true;
    h.game.applyInit(init);
    expect(h.game.pathOrigin).toEqual({ x: self.x, z: self.z });
  });

  it('shows the outskirts lock on the HUD (sector rule outside the grid)', () => {
    const h = start();
    expect(districtAt(-250, -10)).toBe(3);
    h.game.applyInit(nightInit(-250, -10)); // only district 0 is open in the fixture
    dom.frame(30);
    const hud = h.huds.at(-1);
    expect(hud?.district).toBeNull();
    expect(hud?.districtLocked).toBe(true);
  });

  it('Phase C: a broom stroke sends sweep_hit, hides the predicted can, and the server delta settles it', () => {
    const h = start();
    const base = nightInit();
    const self = base.players.find((p) => p.id === base.selfId);
    if (!self) throw new Error('no self');
    const debris = { gen: 1, origin: -256, chunkM: 8, cellM: 0.5, n: 64, loadM: 48 };
    const personal = { ...DEFAULT_PERSONAL, owned: 0b11000111, toolTier: 2, caps: { bufKg: 8, packKg: 10, packL: 8 } };
    h.game.applyInit({ ...base, debris, personal });
    // a can 1.2 m ahead (yaw 0 looks down −z), in the loaded chunk of the player
    const canX = self.x;
    const canZ = self.z - 1.2;
    const chunk = chunkIdAt(canX, canZ);
    if (chunk === null || chunk !== chunkIdAt(self.x, self.z)) throw new Error('fixture spawn moved');
    const load = parseChunkUpdate({ t: 1, load: [loadEntry(chunk, uniformCells(0xff), [{ id: 0x10001, kind: 'can', x: canX, z: canZ, massKg: 0.05 }])] });
    if (!load) throw new Error('bad load');
    h.game.applyDebris(load);
    for (let i = 0; i < 12; i++) dom.frame(30);
    expect(h.debug.at(-1)?.debris).toBe(1); // F3: rendered debris instances

    lockPointer();
    const canvas = document.querySelector('canvas');
    canvas?.dispatchEvent(new MouseEvent('mousedown', { button: 0 }));
    dom.frame(30);
    const first = h.sweeps[0];
    if (!first) throw new Error('no sweep_hit');
    expect(first.hit).toMatchObject({ seq: 1, tool: 2, alt: 0 });
    expect(Math.hypot(first.hit.x - self.x, first.hit.z - self.z)).toBeLessThan(0.5);
    // held LMB: one use per 0.5 s cadence, not one per frame
    for (let i = 0; i < 10; i++) dom.frame(30);
    expect(h.sweeps).toHaveLength(1);
    expect(h.debug.at(-1)?.debris).toBe(0); // predicted pickup: hidden at once
    first.onAck({ ok: true, seq: 1, kg: 0.4, items: [0x10001], pushed: false });
    for (let i = 0; i < 20; i++) dom.frame(30);
    expect(h.sweeps.length).toBeGreaterThanOrEqual(2);
    window.dispatchEvent(new MouseEvent('mouseup', { button: 0 }));
    for (const later of h.sweeps.slice(1)) later.onAck({ ok: false, error: 'x', code: 'SWEEPERS_TOO_FAST' });
    for (let i = 0; i < 40; i++) dom.frame(30);
    expect(h.debug.at(-1)?.debris).toBe(0); // collected per the ack: it stays hidden until its del
    const del = parseChunkUpdate({ t: 2, del: [0x10001], cells: [chunk, 0, 0x00], hx: [[0, 999]] });
    if (!del) throw new Error('bad delta');
    h.game.applyDebris(del);
    for (let i = 0; i < 12; i++) dom.frame(30);
    expect(h.debug.at(-1)?.debris).toBe(0);
    expect(h.toasts).toEqual([]); // TOO_FAST is silent
    // the server's personal_update brings the buffer; the sent anim state showed the sweep
    expect(h.sent.some((s) => s.state === 'SWEEPING_ARCS')).toBe(true);
  });

  it('Phase C: hotbar keys select owned tools, refuse unowned ones locally, G dumps the pack', () => {
    const h = start();
    const debris = { gen: 1, origin: -256, chunkM: 8, cellM: 0.5, n: 64, loadM: 48 };
    h.game.applyInit({ ...nightInit(), debris, personal: { ...DEFAULT_PERSONAL, owned: 0b10000101, toolTier: 0 } });
    lockPointer();
    const key = (code: string): void => {
      window.dispatchEvent(new KeyboardEvent('keydown', { code }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code }));
    };
    key('Digit2'); // blower not owned
    expect(h.actions).toEqual([]);
    expect(h.toasts).toEqual(['Ez az eszköz még nincs meg neked.']);
    key('Digit1'); // best owned broom: 2
    expect(h.actions[0]?.action).toEqual({ kind: 'select', tool: 2 });
    key('Digit5'); // ignored while the switch is pending
    expect(h.actions).toHaveLength(1);
    h.actions[0]?.onAck({ ok: true });
    expect(h.game.personal.toolTier).toBe(2);
    key('Digit5');
    expect(h.actions[1]?.action).toEqual({ kind: 'select', tool: 7 });
    h.actions[1]?.onAck({ ok: false, error: 'Nem ez az eszköz van a kezedben.', code: 'notEquipped' });
    expect(h.game.personal.toolTier).toBe(2);
    key('KeyG');
    expect(h.actions[2]?.action).toEqual({ kind: 'dump' });
    h.actions[2]?.onAck({ ok: true });
    expect(h.toasts.slice(1)).toEqual(['Nem ez az eszköz van a kezedben.', 'Kiborítottad a hátizsákot.']);
  });

  it('Phase C: kicks are limited to one per frame (the nearest can) and two per second', () => {
    const h = start();
    const base = nightInit();
    const self = base.players.find((p) => p.id === base.selfId);
    if (!self) throw new Error('no self');
    h.game.applyInit({ ...base, debris: DEBRIS, personal: { ...DEFAULT_PERSONAL } });
    const chunk = chunkIdAt(self.x, self.z);
    if (chunk === null) throw new Error('fixture spawn moved');
    // 10 cans in contact around the feet (≤ 0.3 m), the nearest at 0.05 m
    const cans = Array.from({ length: 10 }, (_, i) => {
      const r = 0.05 + i * 0.025;
      const a = (i / 10) * Math.PI * 2;
      return { id: 0x20001 + i, kind: 'can' as const, x: self.x + Math.cos(a) * r, z: self.z + Math.sin(a) * r, massKg: 0.05 };
    });
    const load = parseChunkUpdate({ t: 1, load: [loadEntry(chunk, uniformCells(0), cans)] });
    if (!load) throw new Error('bad load');
    h.game.applyDebris(load);
    lockPointer();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
    const kicks = (): Array<{ kind: string; id?: number }> => h.actions.map((a) => a.action).filter((a) => a.kind === 'kick');
    let first = -1;
    for (let i = 0; i < 30 && first < 0; i++) {
      dom.frame(30);
      if (kicks().length > 0) first = i;
    }
    expect(kicks()).toHaveLength(1); // one per frame, even with 10 cans in contact
    dom.frame(30);
    expect(kicks()).toHaveLength(2); // the next frame kicks the next can
    for (let i = 0; i < 25; i++) dom.frame(30); // < 1 s after the first kick
    expect(kicks().length).toBeLessThanOrEqual(2);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
  });

  it('Phase C: a rate-limited select is retried once after 250 ms without a toast', () => {
    vi.useFakeTimers({ toFake: ['setTimeout', 'clearTimeout'] });
    const h = start();
    h.game.applyInit({ ...nightInit(), debris: DEBRIS, personal: { ...DEFAULT_PERSONAL, owned: 0b10000101, toolTier: 0 } });
    lockPointer();
    key('Digit1');
    expect(h.actions.map((a) => a.action)).toEqual([{ kind: 'select', tool: 2 }]);
    const limited: ActionAck = { ok: false, error: 'Túl gyorsan próbálkozol, várj egy kicsit.', code: 'SWEEPERS_RATE_LIMITED' };
    h.actions[0]?.onAck(limited);
    expect(h.game.personal.toolTier).toBe(0);
    vi.advanceTimersByTime(249);
    expect(h.actions).toHaveLength(1);
    vi.advanceTimersByTime(1);
    expect(h.actions[1]?.action).toEqual({ kind: 'select', tool: 2 });
    h.actions[1]?.onAck({ ok: true });
    expect(h.game.personal.toolTier).toBe(2);
    expect(h.toasts).toEqual([]);
    // a second refusal in a row gives up and toasts
    key('Digit5');
    h.actions[2]?.onAck(limited);
    vi.advanceTimersByTime(250);
    h.actions[3]?.onAck(limited);
    expect(h.actions).toHaveLength(4);
    expect(h.toasts).toEqual([limited.error]);
    expect(h.game.personal.toolTier).toBe(2);
  });

  it('Phase C: the stench toast shows only when the previous stench had expired', () => {
    const h = start();
    const base = nightInit();
    h.game.applyInit({ ...base, debris: DEBRIS, personal: { ...DEFAULT_PERSONAL } });
    const stench = (until: number): void => h.game.applyPersonal({ ...DEFAULT_PERSONAL, fx: { stench: until } });
    stench(base.serverTime + 10_000);
    stench(base.serverTime + 10_600); // the next stroke near the cabbage extends it
    stench(base.serverTime + 11_200);
    expect(h.toasts).toEqual(['Bűz! 10 mp-ig lassabban söpörsz.']);
    for (let i = 0; i < 12; i++) dom.frame(1000); // 12 s later it has expired
    stench(base.serverTime + 30_000);
    expect(h.toasts).toHaveLength(2);
  });

  it('Phase C: an hx change repaints the loaded cells of that hex on top of its fill', () => {
    const h = start();
    const base = nightInit();
    const self = base.players.find((p) => p.id === base.selfId);
    if (!self) throw new Error('no self');
    h.game.applyInit({ ...base, debris: DEBRIS, personal: { ...DEFAULT_PERSONAL } });
    const chunk = chunkIdAt(self.x, self.z);
    const { q, r } = worldToHex(self.x, self.z);
    const hex = base.hexes.find((x) => x.q === q && x.r === r);
    if (chunk === null || !hex) throw new Error('fixture spawn moved');
    const load = parseChunkUpdate({ t: 1, load: [loadEntry(chunk, uniformCells(0x50))] });
    if (!load) throw new Error('bad load');
    h.game.applyDebris(load);
    const painted = vi.spyOn(AsphaltCleaningShader.prototype, 'paintCells');
    const hx = parseChunkUpdate({ t: 2, hx: [[hex.id, Math.round(hex.cleanliness * 10) + 7]] });
    if (!hx) throw new Error('bad hx');
    h.game.applyDebris(hx);
    const cells = painted.mock.calls.flatMap(([c]) => [...c]);
    expect(cells.length).toBeGreaterThan(0);
    expect(cells.every((c) => c.byte === 0x50)).toBe(true);
  });

  it('Phase C: the mask uploads only the painted cell instances', () => {
    const h = start();
    const base = nightInit();
    const self = base.players.find((p) => p.id === base.selfId);
    if (!self) throw new Error('no self');
    h.game.applyInit({ ...base, debris: DEBRIS, personal: { ...DEFAULT_PERSONAL } });
    dom.frame(30);
    const chunk = chunkIdAt(self.x, self.z);
    if (chunk === null) throw new Error('fixture spawn moved');
    const ranges = vi.spyOn(THREE.BufferAttribute.prototype, 'addUpdateRange');
    const cells = parseChunkUpdate({ t: 1, cells: [chunk, 0, 0x11, chunk, 1, 0x22, chunk, 2, 0x33] });
    if (!cells) throw new Error('bad cells');
    h.game.applyDebris(cells);
    dom.frame(30);
    const calls = ranges.mock.calls.map(([start, count]) => [start, count]);
    expect(calls).toContainEqual([0, 3 * 16]);
    expect(calls).toContainEqual([0, 3 * 3]);
  });

  it('Phase C: Kofola makes the sprint 15 % faster in the game loop', () => {
    const h = start();
    const base = nightInit();
    const walk = (kofola: boolean): number => {
      h.game.applyInit({ ...base, debris: DEBRIS, personal: { ...DEFAULT_PERSONAL, fx: kofola ? { kofola: base.serverTime + 600_000 } : {} } });
      const self = base.players.find((p) => p.id === base.selfId);
      if (!self) throw new Error('no self');
      dom.frame(30); // the frame clock starts on the first frame (dt 0)
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'ShiftLeft' }));
      window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
      for (let i = 0; i < 10; i++) dom.frame(30);
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
      window.dispatchEvent(new KeyboardEvent('keyup', { code: 'ShiftLeft' }));
      dom.frame(300); // standing still: the next F3 sample shows where the walk ended
      const pose = h.debug.at(-1);
      if (!pose) throw new Error('no debug stats');
      return Math.hypot(pose.x - self.x, pose.z - self.z);
    };
    lockPointer();
    const plain = walk(false);
    const fast = walk(true);
    expect(plain).toBeGreaterThan(0.5);
    expect(fast / plain).toBeCloseTo(KOFOLA_SPRINT, 1);
  });

  it('Phase F: enter a Lada, drive with vehicle_drive, snap on corr, exit back to player_input', () => {
    const h = start();
    // the Lada at its spawn slot (4, −10) heading +x; the player 2 m beside it
    const lada = [1, 3, 400, -1000, 49152, 0, 200, 0, 0, 0, 0, 0, 0];
    const init = nightInit(4, -8);
    const t0 = init.serverTime;
    h.game.applyInit({ ...init, vehicles: parseVehicleList([lada]) });
    lockPointer();
    dom.frame(20);
    key('KeyE');
    const enter = h.enters.at(-1);
    expect(enter).toMatchObject({ id: 1, seat: 0 });
    enter?.onAck({ ok: true, seat: 0 });
    const inputs = h.sent.length;
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
    for (let i = 0; i < 40; i++) dom.frame(25);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
    const last = h.drives.at(-1);
    if (!last) throw new Error('no drive sent');
    expect(last.x).toBeGreaterThan(4.5); // forward = +x at this heading
    expect(last.z).toBeCloseTo(-10, 1);
    expect(h.drives.map((d) => d.seq)).toEqual(h.drives.map((_, i) => i + 1));
    expect(h.sent.length).toBe(inputs); // the driver sends no player_input
    expect(h.vehicleHuds.some((v) => v.dash !== null && v.dash.driver)).toBe(true);
    // the server refused: the row carries corr (flag bit 6) at the old pose
    const corr = parseVehicleUpdate({ t: t0, v: [[1, 3, 400, -1000, 49152, 0, 200, 64, 0, 0, init.selfId, 0, 0]] });
    if (!corr) throw new Error('update');
    h.game.applyVehicles(corr);
    for (let i = 0; i < 3; i++) dom.frame(60);
    const snapped = h.drives.at(-1);
    expect(snapped?.x).toBeCloseTo(4, 1);
    // review M3: drives in flight before the snap come back refused at the same pose: no second snap
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
    for (let i = 0; i < 10; i++) dom.frame(25);
    const moving = h.drives.at(-1)?.x ?? 0;
    expect(moving).toBeGreaterThan(4.05);
    h.game.applyVehicles(corr);
    for (let i = 0; i < 3; i++) dom.frame(25);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
    expect(h.drives.at(-1)?.x ?? 0).toBeGreaterThanOrEqual(moving);
    // an accepted row re-arms the snap: the next refusal snaps again
    const accepted = parseVehicleUpdate({ t: t0 + 50, v: [[1, 3, Math.round(moving * 100), -1000, 49152, 300, 200, 0, 0, 0, init.selfId, 0, 0]] });
    if (!accepted) throw new Error('update');
    h.game.applyVehicles(accepted);
    h.game.applyVehicles(corr);
    for (let i = 0; i < 3; i++) dom.frame(60);
    expect(h.drives.at(-1)?.x).toBeCloseTo(4, 1);
    // review L1/L2/L5: R, Q, B do nothing from the seat; the own horn plays without a toast
    const actionsBefore = h.vehicleActions.length;
    const toastsBefore = h.toasts.length;
    for (const code of ['KeyR', 'KeyQ', 'KeyB']) key(code);
    expect(h.vehicleActions.length).toBe(actionsBefore);
    expect(h.toasts.length).toBe(toastsBefore);
    const horn = parseVehicleUpdate({ t: t0 + 60, v: [], horn: [1] });
    if (!horn) throw new Error('update');
    h.game.applyVehicles(horn);
    expect(h.toasts.length).toBe(toastsBefore);
    expect(h.game.audio.played.at(-1)).toBe('sfx_ifa_horn');
    // H.8: N switches the Lada's radio on (local, toasted); leaving the seat switches it off
    key('KeyN');
    expect(h.game.radioOn).toBe(true);
    expect(h.toasts.at(-1)).toBe('Miskolc FM 88,6 – bekapcsolva');
    key('KeyE');
    const exit = h.vehicleActions.at(-1);
    expect(exit?.action).toEqual({ kind: 'exit' });
    exit?.onAck({ ok: true, x: 4, z: -11.4 });
    const freed = parseVehicleUpdate({ t: t0 + 100, v: [lada] }); // the seat is free again
    if (!freed) throw new Error('update');
    h.game.applyVehicles(freed);
    expect(h.game.radioOn).toBe(false);
    expect(h.toasts.at(-1)).toBe('Miskolc FM 88,6 – kikapcsolva');
    key('KeyN'); // on foot: nothing
    expect(h.game.radioOn).toBe(false);
    for (let i = 0; i < 30; i++) dom.frame(40);
    expect(h.sent.length).toBeGreaterThan(inputs); // on foot again
    expect(h.sent.at(-1)?.z).toBeCloseTo(-11.4, 1);
  });

  it('Phase G: robots render, Tab opens the tablet, E frees a jammed robot first, an alert shows its subtitle', () => {
    const h = start();
    // a jammed Béla 1 m from the player, a parked Rómeó with a zone
    const bela = [1, 0, 400, -900, 0, 6, 500, 300, 1 | 4, 7, 0, 0, 0, 0];
    const romeo = [2, 2, 1000, -900, 0, 0, 1000, 0, 128, 8, 0, 20, -30, 40];
    const init = nightInit(4, -8);
    h.game.applyInit({ ...init, robots: parseRobotInit({ rows: [bela, romeo], upg: 2 }) });
    lockPointer();
    dom.frame(20);
    dom.frame(300);
    const fleet = h.fleets.at(-1);
    expect(fleet?.rows.map((r) => [r.id, r.state, r.alarm])).toEqual([[1, 'Beragadt!', true], [2, 'Parkol', false]]);
    expect(fleet?.upg).toBe(2);
    expect(fleet?.counts).toEqual([1, 0, 1]);
    expect(h.debug.at(-1)?.robots).toBe(2);
    key('Tab');
    expect(h.panels).toEqual(['pda']);
    key('KeyE');
    const free = h.frees.at(-1);
    expect(free?.id).toBe(1);
    free?.onAck({ ok: true, state: 2 });
    expect(h.toasts).toContain('Kiszabadítva: Robotseprű Béla #1');
    const u = parseRobotUpdate({ t: init.serverTime + 100, r: [[1, 0, 400, -900, 0, 3, 500, 1200, 0, 7, 0, 0, 0, 0]], alert: [[1, 0, 0]] });
    if (!u) throw new Error('robot_update');
    h.game.applyRobots(u);
    expect(h.subtitles).toEqual(['Figyelem! Tartály nyolcvan százalékon. Visszatérek a bázisra, főnök!']);
    for (let i = 0; i < 5; i++) dom.frame(40);
    expect(h.fleets.at(-1)?.rows[0]?.state).toBe('Tele – hazafelé');
  });

  it('Phase H: V opens the wheel, the mouse travel selects a sector, release shouts it; the broadcast speaks within 60 m', () => {
    const h = start();
    const init = nightInit(4, -8);
    h.game.applyInit(init);
    lockPointer();
    dom.frame(20);
    const canvas = document.querySelector('canvas');
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyV' }));
    expect(h.wheels).toEqual([null]);
    const move = new MouseEvent('mousemove');
    Object.defineProperty(move, 'movementX', { value: 45 });
    Object.defineProperty(move, 'movementY', { value: 0 });
    canvas?.dispatchEvent(move);
    dom.frame(20);
    expect(h.wheels.at(-1)).toBe(2);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyV' }));
    expect(h.shouts).toEqual([2]);
    // a tap without travel sends nothing
    key('KeyV');
    expect(h.shouts).toEqual([2]);
    const self = init.selfId;
    h.game.applyShout({ id: self, line: 2, x: 900, z: 900 }); // own: always
    h.game.applyShout({ id: self + 100, line: 0, x: 4 + 61, z: -8 }); // 61 m away: nothing
    h.game.applyShout({ id: self + 100, line: 1, x: 4 + 30, z: -8 });
    const name = init.players.find((p) => p.id === self)?.username ?? '';
    expect(h.subtitles).toEqual([`${name}: Toljad a mérlegre, jön a lóvé!`, 'Játékos: Megtaláltam a rezet! Ide a talicskával!']);
  });

  it('Phase H: footsteps pick their surface and the listener follows the camera every frame', () => {
    const h = start();
    h.game.applyInit(nightInit(4, -8));
    lockPointer();
    window.dispatchEvent(new KeyboardEvent('keydown', { code: 'KeyW' }));
    for (let i = 0; i < 60; i++) dom.frame(25);
    window.dispatchEvent(new KeyboardEvent('keyup', { code: 'KeyW' }));
    expect(h.game.audio.played.some((id) => id.startsWith('step_'))).toBe(true);
    expect(Math.hypot(h.game.audio.listenerX - 4, h.game.audio.listenerZ + 8)).toBeGreaterThan(0.5);
    expect(h.debug.at(-1)?.audio).toEqual({ live: 0, cap: 24 });
  });
  it('Phase I: M / Tab open the map / PDA; guest build gating, security toasts, one celebration with float, fanfare and fireworks', () => {
    const h = start();
    const init = nightInit(4, -8);
    const security = { ...DEFAULT_SECURITY, hostId: 99, hostName: 'Béla', guestBuild: false };
    h.game.applyInit({ ...init, security, cleared: 0 });
    lockPointer();
    dom.frame(20);
    expect(h.securities.at(-1)).toMatchObject({ host: false, buildLocked: true, robotsLocked: false });
    key('KeyM');
    key('Tab');
    expect(h.panels).toEqual(['map', 'pda']);
    key('KeyB');
    expect(h.toasts).toContain(SWEEPERS_ERRORS.noBuildAccess);
    h.game.applySecurity({ ...security, hostName: 'Józsi', guestRobots: false });
    expect(h.toasts).toContain('Új gazda: Józsi');
    expect(h.toasts.some((t) => t.startsWith('Biztonsági beállítás módosítva: Vendégek irányíthatják a robotokat'))).toBe(true);
    expect(h.securities.at(-1)?.robotsLocked).toBe(true);
    const funds = h.huds.at(-1)?.teamFunds ?? 0;
    const ev = { district: 1, bonus: 150_000, teamFunds: funds + 150_000, lifetimeEarned: 150_000, cleared: 2 };
    h.game.applyDistrictCleared(ev);
    h.game.applyDistrictCleared(ev); // a repeat never pays or celebrates again
    expect(h.celebrations).toEqual([1]);
    expect(h.floats).toEqual([{ target: 'team', delta: 150_000 }]);
    expect(h.huds.at(-1)?.teamFunds).toBe(funds + 150_000);
    expect(h.game.audio.played).toContain('sfx_district_fanfare');
    dom.frame(20);
    expect(h.game.fireworksActive).toBe(true);
    expect(h.debug.at(-1)?.plannedDrawCalls ?? 0).toBeLessThanOrEqual(DRAW_CALL_LIMIT);
  });
  it('Phase I: E tries the locked driver seat, falls back to a passenger seat on the refusal; M opens nothing while the pointer is free', () => {
    const h = start();
    const lada = [1, 3, 400, -1000, 49152, 0, 200, 0, 0, 0, 0, 0, 0];
    const init = nightInit(4, -8);
    h.game.applyInit({ ...init, vehicles: parseVehicleList([lada]), security: { ...DEFAULT_SECURITY, hostId: 99, hostName: 'Béla', ignitionLock: true, owners: new Map([[1, 'Béla']]) } });
    key('KeyM');
    expect(h.panels).toEqual([]);
    lockPointer();
    for (let i = 0; i < 3; i++) dom.frame(120);
    expect(h.vehicleHuds.at(-1)?.prompt).toBe(IGNITION_PROMPT);
    key('KeyE');
    expect(h.enters.map((e) => e.seat)).toEqual([0]);
    h.enters[0]?.onAck({ ok: false, error: SWEEPERS_ERRORS.ignitionLocked, code: 'SWEEPERS_REFUSED' });
    expect(h.enters.map((e) => e.seat)).toEqual([0, 1]);
    expect(h.toasts).not.toContain(SWEEPERS_ERRORS.ignitionLocked);
    h.enters[1]?.onAck({ ok: false, error: SWEEPERS_ERRORS.seatTaken, code: 'SWEEPERS_REFUSED' });
    expect(h.toasts).toContain(SWEEPERS_ERRORS.seatTaken);
  });

  it('Phase I: a district bonus floats once when the economy event with the same funds follows (the wire order)', () => {
    const h = start();
    const economy = {
      funds: 1000, bp: 0,
      grid: { st: 0 as const, pf: 1, solarW: 0, genW: 0, demandW: 0, battWh: 0, dieselL: 0, genOn: false },
      lme: { epoch: 0, pct: [0, 0, 0] as const, until: 0, msg: '' },
      insp: { at: 1e15, kg: [0, 0, 0, 0, 0, 0], quota: [0, 0, 0, 0, 0, 0] }
    };
    const init = nightInit(4, -8);
    h.game.applyInit({ ...init, economy });
    h.game.applyDistrictCleared({ district: 1, bonus: 150_000, teamFunds: 151_000, lifetimeEarned: 150_000, cleared: 2 });
    h.game.applyEconomy({ t: init.serverTime + 1, funds: 151_000, coins: [] });
    expect(h.floats).toEqual([{ target: 'team', delta: 150_000 }]);
    h.game.applyEconomy({ t: init.serverTime + 2, funds: 151_500, coins: [] });
    expect(h.floats).toEqual([{ target: 'team', delta: 150_000 }, { target: 'team', delta: 500 }]);
  });
});
