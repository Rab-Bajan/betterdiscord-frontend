// Phase I client: avatar rig + animation table, M map helpers, PDA tree / tabs, Szoba, HUD bars, ticker,
// celebration, fireworks, shop groups.
import { describe, it, expect } from 'vitest';
import React from 'react';
import { renderToStaticMarkup } from 'react-dom/server';
import * as THREE from 'three';
import { AvatarRig, CROSSFADE_S, LOWER_CLIPS, RIG_BONES, UPPER_CLIPS, animPair, rigClips } from '../../../../../src/features/games/sweepers/lib/world/avatarRig';
import { FIGURE_DRAW_CALLS } from '../../../../../src/features/games/sweepers/lib/world/RemotePlayers';
import { PLAYER_ANIM_STATES } from '../../../../../src/features/games/sweepers/types';
import { DEFAULT_PERSONAL } from '../../../../../src/features/games/sweepers/debrisTypes';
import { cleanlinessTone, formatFt, SWEEPERS_THEME as T } from '../../../../../src/features/games/sweepers/theme';
import { MAP_LEGEND, beltColor, districtLabels, mapPins } from '../../../../../src/features/games/sweepers/components/DistrictMap';
import { PDA_TABS } from '../../../../../src/features/games/sweepers/components/Pda';
import { NOT_AT_WORKBENCH, upgradeTree } from '../../../../../src/features/games/sweepers/components/UpgradeTree';
import RoomSecurity, { szobaView, toggleRequest } from '../../../../../src/features/games/sweepers/components/RoomSecurity';
import ToolHud, { FILL_COLOR } from '../../../../../src/features/games/sweepers/components/ToolHud';
import { celebrationLines } from '../../../../../src/features/games/sweepers/components/HUDOverlay';
import { soldRows } from '../../../../../src/features/games/sweepers/components/StatsTab';
import { TEAM_GROUPS, teamOffers } from '../../../../../src/features/games/sweepers/components/ShopPanel';
import { SFX_IDS, sfxLayers } from '../../../../../src/features/games/sweepers/lib/audio/SweepersAudio';
import { FIREWORKS, FIREWORK_DRAW_CALLS, Fireworks, launchSites } from '../../../../../src/features/games/sweepers/lib/world/Fireworks';
import { DEFAULT_SECURITY } from '../../../../../src/features/games/sweepers/coopTypes';
import type { SweepersPlayerHud, SweepersRadar, SweepersSecurityHud } from '../../../../../src/features/games/sweepers/lib/engine/SweepersGame';
import type { LayoutBuilding } from '../../../../../src/features/games/sweepers/worldTypes';
import type { PlayerSnapshot } from '../../../../../src/features/games/sweepers/types';

const LOWER_BONES = new Set(['hips', 'thighL', 'shinL', 'thighR', 'shinR']);
const UPPER_BONES = new Set(['spine', 'chest', 'upperArmL', 'forearmL', 'upperArmR', 'forearmR']);

describe('Phase I avatar rig (137/138)', () => {
  it('12 bones, one skinned mesh per figure: FIGURE_DRAW_CALLS stays 2', () => {
    expect(RIG_BONES).toHaveLength(12);
    const rig = new AvatarRig(0xff0000);
    expect(rig.mesh).toBeInstanceOf(THREE.SkinnedMesh);
    expect(rig.mesh.skeleton.bones.map((b) => b.name)).toEqual([...RIG_BONES]);
    const g = rig.mesh.geometry;
    expect(g.getAttribute('skinIndex').count).toBe(g.getAttribute('position').count);
    expect(Math.max(...Array.from(g.getAttribute('skinIndex').array))).toBe(RIG_BONES.length - 1);
    expect(FIGURE_DRAW_CALLS).toBe(2);
    rig.dispose();
  });
  it('one clip per lower / upper state, lower and upper on disjoint bones', () => {
    const clips = rigClips();
    for (const name of [...LOWER_CLIPS, ...UPPER_CLIPS]) expect(clips.get(name), name).toBeDefined();
    for (const name of LOWER_CLIPS) for (const t of clips.get(name)?.tracks ?? []) expect(LOWER_BONES.has(t.name.split('.')[0] ?? ''), `${name} ${t.name}`).toBe(true);
    for (const name of UPPER_CLIPS) for (const t of clips.get(name)?.tracks ?? []) expect(UPPER_BONES.has(t.name.split('.')[0] ?? ''), `${name} ${t.name}`).toBe(true);
  });
  it('the 8 states → (lower, upper) table; legs by speed, seated sits', () => {
    const table = PLAYER_ANIM_STATES.map((s) => [s, animPair(s, 3, false)]);
    expect(Object.fromEntries(table)).toEqual({
      IDLE: { lower: 'WALK', upper: 'ARMS_WALK' },
      WALK: { lower: 'WALK', upper: 'ARMS_WALK' },
      SPRINT: { lower: 'WALK', upper: 'ARMS_WALK' },
      SWEEPING_ARCS: { lower: 'WALK', upper: 'SWEEP' },
      HOLDING_BAG: { lower: 'WALK', upper: 'HOLD_BAG' },
      OPERATING_VACUUM: { lower: 'WALK', upper: 'VACUUM' },
      DRIVING_VEHICLE: { lower: 'SIT', upper: 'WHEEL' },
      PUSHING_CART: { lower: 'WALK', upper: 'PUSH' }
    });
    expect(animPair('IDLE', 0, false)).toEqual({ lower: 'IDLE', upper: 'ARMS_IDLE' });
    expect(animPair('SPRINT', 7, false)).toEqual({ lower: 'SPRINT', upper: 'ARMS_SPRINT' });
    expect(animPair('IDLE', 5, true)).toEqual({ lower: 'SIT', upper: 'ARMS_IDLE' });
  });
  it('a state change cross-fades in 0.2 s', () => {
    expect(CROSSFADE_S).toBe(0.2);
    const rig = new AvatarRig(0x00ff00);
    rig.play({ lower: 'IDLE', upper: 'ARMS_IDLE' });
    rig.update(0.5);
    rig.play({ lower: 'WALK', upper: 'SWEEP' });
    const walk = rig.mixer.existingAction(rigClips().get('WALK') ?? new THREE.AnimationClip());
    const idle = rig.mixer.existingAction(rigClips().get('IDLE') ?? new THREE.AnimationClip());
    rig.update(0.1);
    expect(idle?.getEffectiveWeight()).toBeGreaterThan(0);
    expect(idle?.getEffectiveWeight()).toBeLessThan(1);
    rig.update(0.15);
    expect(idle?.getEffectiveWeight()).toBe(0);
    expect(walk?.getEffectiveWeight()).toBe(1);
    rig.dispose();
  });
});

const radar: SweepersRadar = {
  x: 1, z: 2, yaw: 0, selfColor: '#FF0000',
  players: [{ id: 2, x: 5, z: 5, rotY: 0, color: '#00FF00' }],
  hexes: [{ id: 0, q: 0, r: 0, district: 0, cleanliness: 40 }, { id: 1, q: 1, r: 0, district: 0, cleanliness: 80 }, { id: 2, q: 0, r: 1, district: 1, cleanliness: 95 }],
  unlocked: new Set([0]),
  weighbridge: null
};

describe('Phase I M map (144)', () => {
  it('colour bands < 50 / 50–89 / ≥ 90 and the legend', () => {
    expect([49.9, 50, 89.9, 90].map(cleanlinessTone)).toEqual([T.red, T.orange, T.orange, T.green]);
    expect(MAP_LEGEND.map(([l]) => l)).toEqual(['Piszkos', 'Közepes', 'Ragyogó', 'Csapattárs', 'Jármű', 'Robot', 'Szalag']);
  });
  it('pins come from the stores (vehicles, robots, team, self last); district % is the mean of its hexes', () => {
    const pins = mapPins(radar, { vehicles: [{ x: 3, z: 3, type: 2 }], robots: [{ x: 4, z: 4, type: 0 }], belts: [], powered: true });
    expect(pins.map((p) => p.kind)).toEqual(['vehicle', 'robot', 'player', 'self']);
    expect(pins[3]).toMatchObject({ x: 1, z: 2, color: '#FF0000' });
    expect(districtLabels(radar.hexes).map((l) => [l.district, l.pct])).toEqual([[0, 60], [1, 95]]);
    expect(beltColor(true)).toBe('#7655F5');
    expect(beltColor(false)).not.toBe('#7655F5');
  });
});

describe('Phase I PDA (145)', () => {
  it('tab order', () => {
    expect(PDA_TABS.map(([, l]) => l)).toEqual(['Fejlesztések', 'Logisztika', 'Géppark', 'Statisztika', 'Szoba']);
  });
  it('the tree: owned / next / locked by the previous level, with the shop row as the buy', () => {
    const nodes = upgradeTree({ ...DEFAULT_PERSONAL, cash: 1e6, owned: 0b10000011, widthLvl: 1, backpackTier: 0 }, { funds: 1e6, bp: 0b0001, dieselL: 0, unlocked: [0], robots: { counts: [0, 0, 0], freeDocks: 1, upg: 0b010 } });
    const by = new Map(nodes.map((n) => [n.key, n]));
    expect(nodes.filter((n) => n.branch === 'Eszközök')).toHaveLength(6);
    expect(by.get('tool.1')?.status).toBe('owned');
    expect(by.get('tool.2')).toMatchObject({ status: 'next', offer: { buy: { item: 'tool', tier: 2 } } });
    expect([1, 2, 3, 4, 5].map((l) => by.get(`width.${l}`)?.status)).toEqual(['owned', 'next', 'locked', 'locked', 'locked']);
    expect(by.get('width.2')?.offer?.buy).toEqual({ item: 'width', level: 2 });
    expect(by.get('width.3')?.offer).toBeNull();
    expect(nodes.filter((n) => n.branch === 'Hátizsák')).toHaveLength(4);
    expect(nodes.filter((n) => n.branch === 'Sörtekeménység')).toHaveLength(3);
    expect(by.get('blueprint.0')?.status).toBe('owned');
    expect(by.get('blueprint.1')?.offer?.buy).toEqual({ item: 'blueprint', tier: 1 });
    expect([0, 1, 2].map((t) => by.get(`robotUpg.${t}`)?.status)).toEqual(['next', 'owned', 'next']);
    expect(NOT_AT_WORKBENCH).toBe('A MÉH irodában vásárolható');
  });
  it('Statisztika rows: copper, iron, cans, dust, seed', () => {
    expect(soldRows([12.34, 5.6, 17, 8.9, 2.15]).map(([l, v]) => `${l}=${v}`)).toEqual(['Vörösréz=2,15 kg', 'Ócskavas=8,9 kg', 'Alumínium doboz=17 db', 'Por=12,34 kg', 'Napraforgóhéj=5,6 kg']);
  });
});

const roster: PlayerSnapshot[] = [
  { id: 2, accountId: 'acc', username: 'Béla', avatarColor: '#fff', x: 0, y: 0, z: 0, rotY: 0, state: 'IDLE', tool: 0, carry: 0 },
  { id: 3, accountId: null, username: 'Vendég', avatarColor: '#fff', x: 0, y: 0, z: 0, rotY: 0, state: 'IDLE', tool: 0, carry: 0 }
];
const secHud = (host: boolean): SweepersSecurityHud => ({ security: { ...DEFAULT_SECURITY, hostId: host ? 1 : 2, hostName: host ? 'Én' : 'Béla' }, host, selfId: 1, buildLocked: false, robotsLocked: false });

describe('Phase I Szoba (148)', () => {
  it('the host gets live toggles and authenticated transfer targets; a guest reads only', () => {
    const host = szobaView(secHud(true), roster);
    expect(host.title).toBe('Gazda: Én');
    expect(host.toggles.every((t) => !t.disabled)).toBe(true);
    expect(host.targets).toEqual([{ id: 2, name: 'Béla' }]);
    const guest = szobaView(secHud(false), roster);
    expect(guest.toggles.every((t) => t.disabled)).toBe(true);
    expect(guest.targets).toEqual([]);
    expect(szobaView({ ...secHud(false), security: DEFAULT_SECURITY }, roster).title).toBe('Nincs gazda');
    const html = renderToStaticMarkup(React.createElement(RoomSecurity, { hud: secHud(false), roster, onSend: () => undefined, onAudio: () => undefined }));
    expect(html).toContain('Vendégek építhetnek és bonthatnak');
    expect(html).toContain('Hangbeállítások');
    expect(html).not.toContain('Gazda átadása');
  });
  it('each toggle sends its flipped value', () => {
    expect(toggleRequest('guestBuild', true)).toEqual({ guestBuild: false });
    expect(toggleRequest('ignitionLock', false)).toEqual({ ignitionLock: true });
    expect(toggleRequest('protectBelts', false)).toEqual({ protectBelts: true });
    expect(toggleRequest('guestRobots', true)).toEqual({ guestRobots: false });
  });
});

describe('Phase I HUD (142/143/141)', () => {
  const hud: SweepersPlayerHud = { personal: { ...DEFAULT_PERSONAL, food: 420, drink: 0 }, tool: 0, stamina: 80, fx: { stench: false, beer: false, kofola: false }, shop: { workbench: false, kiosk: false }, debris: true, carrying: false, bagTier: null, tie: 0, sprinting: true };
  it('hunger / thirst bars and the SPRINT chip; the fill gauge is #7655F5', () => {
    const html = renderToStaticMarkup(React.createElement(ToolHud, { hud }));
    expect(html).toContain('Éhség');
    expect(html).toContain('Szomjúság');
    expect(html).toContain('width:42%');
    expect(html).toContain('width:0%');
    expect(html).toContain('SPRINT');
    expect(renderToStaticMarkup(React.createElement(ToolHud, { hud: { ...hud, sprinting: false } }))).not.toContain('SPRINT');
    expect(FILL_COLOR).toBe('#7655F5');
  });
  it('the celebration banner', () => {
    expect(celebrationLines({ district: 1, bonus: 150_000 })).toEqual(['KERÜLET MEGTISZTÍTVA!', 'AVAS LAKÓTELEP – 95% TISZTA', `+${formatFt(150_000)} a csapatkasszába`]);
  });
  it('fanfare and firework pop are synthesised ids', () => {
    for (const id of ['sfx_district_fanfare', 'sfx_firework_pop'] as const) {
      expect(SFX_IDS).toContain(id);
      expect(sfxLayers(id).length).toBeGreaterThan(0);
    }
  });
});

describe('Phase I fireworks (141)', () => {
  it('12 rockets from the tallest roofs (panel10 first), +1 draw only while active, gone after 10 s', () => {
    const b = (id: string, kind: LayoutBuilding['kind'], h: number, district = 1): LayoutBuilding => ({ id, kind, district, x: h, z: 0, w: 1, d: 1, h, rotY: 0 });
    const sites = launchSites([b('a', 'factory_hall', 40), b('b', 'panel10', 30), b('c', 'panel10', 33), b('d', 'panel10', 50, 2)], [], 1, () => 0);
    expect(sites.map((s) => s.y)).toEqual([33, 30, 40]);
    expect(launchSites([], [{ x: 7, z: 8 }], 1, () => 2)).toEqual([{ x: 7, y: 2, z: 8 }]);
    const fw = new Fireworks();
    expect(FIREWORK_DRAW_CALLS).toBe(1);
    expect(fw.active).toBe(false);
    fw.start(sites, 0);
    let pops = 0;
    for (let t = 0; t <= FIREWORKS.durationMs + 500; t += 100) {
      fw.update(t, () => (pops += 1));
      if (t < FIREWORKS.durationMs) expect(fw.active, `t=${t}`).toBe(true);
    }
    expect(pops).toBe(12);
    expect(fw.active).toBe(false);
    fw.dispose();
  });
});

describe('Phase I shop groups (146)', () => {
  it('Csapatkassza offers fall into the five groups; a bought vehicle shows its owner', () => {
    const offers = teamOffers({ funds: 1e6, bp: 0, dieselL: 0, unlocked: [0], vehicles: [2], jerry: 0, robots: { counts: [0, 0, 0], freeDocks: 1, upg: 0 }, owners: new Map([[2, 'Béla']]) });
    expect(offers.every((o) => o.group !== undefined && (TEAM_GROUPS as readonly string[]).includes(o.group))).toBe(true);
    expect(new Set(offers.map((o) => o.group))).toEqual(new Set(TEAM_GROUPS));
    expect(offers.find((o) => o.key === 'vehicle.2')?.detail).toContain('Tulajdonos: Béla');
    expect(offers.find((o) => o.key === 'vehicle.3')?.detail).not.toContain('Tulajdonos');
  });
});
