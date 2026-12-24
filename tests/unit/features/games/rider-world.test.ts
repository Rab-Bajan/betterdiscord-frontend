import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createBody } from '../../../../src/features/games/rider/lib/body';
import { createPedestrians } from '../../../../src/features/games/rider/lib/peds';
import { planeRoutes } from '../../../../src/features/games/rider/lib/planes';
import { createWorld } from '../../../../src/features/games/rider/lib/world';
import { LANDMARKS, landmarkAt } from '../../../../src/features/games/rider/lib/world/landmarks';
import type { World } from '../../../../src/features/games/rider/types';

// Node has no canvas: a 2D context that accepts every call and returns blank pixels.
function fakeCanvas() {
  const canvas = { width: 0, height: 0, getContext: () => ctx };
  const pixels = () => ({ data: new Uint8ClampedArray(4) });
  const special: Record<string, unknown> = {
    canvas, getImageData: pixels, createImageData: pixels,
    createLinearGradient: () => ({ addColorStop() {} }), createRadialGradient: () => ({ addColorStop() {} }),
  };
  const ctx = new Proxy(special, { get: (t, k: string) => t[k] ?? (() => {}), set: () => true });
  return canvas;
}

describe('rider world and pedestrians', () => {
  beforeEach(() => { vi.stubGlobal('document', { createElement: fakeCanvas }); });
  afterEach(() => { vi.unstubAllGlobals(); });

  it('builds the same city every session and frees everything it added', () => {
    const scene = new THREE.Scene();
    const session = () => {
      const world = createWorld(scene), peds = createPedestrians(scene, world, 5);
      const live = new Set<unknown>();
      const track = (o: THREE.BufferGeometry | THREE.Material | THREE.Texture | THREE.InstancedMesh) => {
        live.add(o);
        (o as THREE.EventDispatcher<{ dispose: object }>).addEventListener('dispose', () => { live.delete(o); });
      };
      track(scene.environment!);
      scene.traverse((o) => {
        if (!(o instanceof THREE.Mesh)) return;
        if (o instanceof THREE.InstancedMesh) track(o);
        track(o.geometry);
        for (const m of [o.material, o.customDepthMaterial].flat()) {
          if (!m) continue;
          track(m);
          Object.values(m).forEach((v) => { if (v instanceof THREE.Texture) track(v); });
        }
      });
      expect(live.size).toBeGreaterThan(50);
      const boxes = JSON.stringify(world.buildings);
      peds.dispose(); world.dispose();
      expect(live.size).toBe(0);
      expect(scene.children).toHaveLength(0);
      expect([scene.fog, scene.background, scene.environment]).toEqual([null, null, null]);
      return boxes;
    };
    expect(session()).toBe(session());
  }, 20_000);

  it('hides props, balconies and buildings beyond their distance, and brings them back on approach', () => {
    const scene = new THREE.Scene(), world = createWorld(scene), box = new THREE.Box3();
    const list = (visible: boolean) => {
      const out: THREE.Mesh[] = [];
      scene.traverse((o) => { if (o instanceof THREE.Mesh && o.frustumCulled && o.visible === visible) out.push(o); });
      return out;
    };
    const far = (m: THREE.Mesh) => {
      box.setFromObject(m);
      box.min.y = -Infinity; box.max.y = Infinity; // along the ground
      return box.distanceToPoint(world.camPos);
    };
    const hidden = () => list(false);
    for (const [high, limit, view] of [[true, 300, 900], [false, 180, 450]] as const) {
      expect(world.setDetail(high)).toBe(view);
      expect((scene.fog as THREE.Fog).far).toBe(view); // cut off only where the fog is solid
      for (const x of [-890, 0, 890]) {
        world.camPos.set(x, 3, x);
        world.update(0.016);
        expect(hidden().length).toBeGreaterThan(5);
        for (const m of hidden()) expect(far(m)).toBeGreaterThanOrEqual(limit);
        // what is still drawn beyond the props' distance is a building, road or hill
        for (const m of list(true)) {
          const d = far(m);
          if (d < limit) continue;
          expect(m).not.toBeInstanceOf(THREE.InstancedMesh);
          expect(d).toBeLessThan(view);
        }
      }
    }
    world.camPos.set(0, 3, 0);
    world.update(0.016);
    const onStreet = hidden();
    world.camPos.y = 118; // flying straight up changes nothing below
    world.update(0.016);
    expect(hidden()).toEqual(onStreet);
    world.dispose();
  }, 20_000);

  it('builds balconies one cell a frame around the rider, frees them behind, and rebuilds them alike', () => {
    const scene = new THREE.Scene(), world = createWorld(scene), root = scene.getObjectByName('rider-world')!;
    const base = new Set(root.children), tiles = () => root.children.filter((o): o is THREE.Mesh => !base.has(o));
    const shapes = () => new Map(tiles().map(({ geometry: g }) => {
      g.computeBoundingBox();
      return [g.boundingBox!.getCenter(new THREE.Vector3()).toArray().join(), g.getAttribute('position').count];
    }));
    world.setDetail(true);
    const start = shapes(), seen = new Set<THREE.Mesh>();
    let live = 0, most = 0, freed = 0;
    const track = () => {
      const now = tiles();
      for (const m of now) if (!seen.has(m)) { seen.add(m); m.geometry.addEventListener('dispose', () => { freed++; }); }
      live = now.length;
      most = Math.max(most, live);
    };
    track();
    const go = (x: number, z: number) => {
      const before = seen.size;
      world.camPos.set(x, 3, z);
      world.update(1 / 60);
      track();
      expect(seen.size - before).toBeLessThanOrEqual(1);
    };
    for (let s = 0; s <= 890; s += 1.25) go(s, 37); // 75 m/s
    for (let s = 37; s <= 890; s += 1.25) go(890, s);
    expect(live).toBeLessThan(start.size); // the far corner has fewer neighbours
    for (let s = 890; s >= 0; s -= 1.25) go(s, Math.max(s, 37));
    expect(seen.size).toBeGreaterThan(start.size * 2);
    expect(freed).toBe(seen.size - live);
    expect(most).toBeLessThan(start.size * 2);
    const again = shapes();
    for (const [at, n] of start) expect(again.get(at)).toBe(n);
    world.dispose();
    expect(freed).toBe(seen.size);
  }, 30_000);

  it('keeps every pedestrian near a rider in the far corner, and draws only those in view', () => {
    const scene = new THREE.Scene(), world = createWorld(scene), peds = createPedestrians(scene, world, 60);
    world.camPos.set(890, 2, 890);
    for (let i = 0; i < 200; i++) peds.update(1 / 60);
    for (const { pos } of peds.list) {
      expect(pos.distanceTo(world.camPos)).toBeLessThan(231);
      expect(Math.max(Math.abs(pos.x), Math.abs(pos.z))).toBeLessThan(world.half);
    }
    const camera = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 900), dir = new THREE.Vector3();
    const parts = scene.getObjectByName('rider-peds')!.children as THREE.InstancedMesh[];
    const drawn = (yaw: number) => {
      camera.position.set(890, 2, 890);
      camera.rotation.set(0, yaw, 0);
      camera.updateMatrixWorld();
      scene.onBeforeRender(...([null, scene, camera, null] as unknown as Parameters<typeof scene.onBeforeRender>));
      return Math.min(...parts.map((m) => m.count));
    };
    expect(drawn(-Math.PI * 0.75)).toBeLessThan(10); // out of the map
    const n = drawn(Math.PI / 4), ahead = peds.list.filter(({ pos }) => camera.getWorldDirection(dir).angleTo(pos.clone().sub(camera.position)) < 0.6).length;
    expect(ahead).toBeGreaterThan(10);
    expect(n).toBeGreaterThanOrEqual(ahead);
    peds.dispose(); world.dispose();
  }, 20_000);

  it('rides exactly the same with the nearby boxes as with all of them, and never into a building', () => {
    const world = createWorld(new THREE.Scene()), boxes = world.buildings.map((b) => b.box);
    expect(boxes.length).toBeGreaterThan(700);
    let seed = 5, high = 0;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 24; n++) {
      const a = createBody(world), b = createBody(world, () => boxes), flies = n % 2 > 0;
      const x = Math.round((rnd() - 0.5) * 22) * 75, yaw = rnd() * 6.3;
      let z = 0;
      do z = (rnd() - 0.5) * 1700; while (landmarkAt(x, z)); // some roads end at a landmark
      for (const body of [a, b]) {
        body.pos.set(x, 1, z);
        body.fwd.set(Math.sin(yaw), 0, Math.cos(yaw));
        body.stats = { maxSpeed: 46, accel: 20, jump: 9, wings: { climb: 9, seconds: 8 } };
      }
      let turn = 0;
      for (let i = 0; i < 1200; i++) {
        if (i % 40 === 0) turn = (rnd() - 0.5) * 3;
        const inp = { throttle: 1, turn: turn / 60, sprint: true, jump: rnd() < 0.02, fly: flies && i % 400 < 200 };
        if (i === 500) { a.launch(40); b.launch(40); }
        if (i === 700) { a.dash(75, 2); b.dash(75, 2); }
        a.step(1 / 60, inp); b.step(1 / 60, inp);
        if (!a.pos.equals(b.pos) || !a.fwd.equals(b.fwd)) expect.fail(`ride ${n} differs at step ${i}: ${a.pos.toArray()} / ${b.pos.toArray()}`);
        if (boxes.some((box) => box.containsPoint(a.pos))) expect.fail(`ride ${n} is inside a building at step ${i}`);
        high = Math.max(high, a.pos.y);
      }
    }
    expect(high).toBeGreaterThan(20); // it did climb
    world.dispose();
  }, 60_000);

  it('keeps houses, cars and sidewalks out of the landmarks, and every sidewalk connected', () => {
    const world = createWorld(new THREE.Scene()), at = new THREE.Vector3();
    /** How far a spot lies behind the edge of its landmark, 0 outside. */
    const depth = ({ x, z }: THREE.Vector3) => {
      const l = landmarkAt(x, z);
      return l ? Math.min(x - l.x0, l.x1 - x, z - l.z0, l.z1 - z) : 0;
    };
    for (const { pos } of world.cars.list) expect(depth(pos)).toBeLessThan(5); // parked on the road around it at most
    let own = 0;
    for (const { box } of world.buildings) {
      const { min, max } = box, inside = landmarkAt(box.getCenter(at).x, at.z);
      if (!inside) {
        for (const l of LANDMARKS) expect(max.x > l.x0 && min.x < l.x1 && max.z > l.z0 && min.z < l.z1).toBe(false);
        continue;
      }
      own++;
      expect(Math.min(min.x - inside.x0, inside.x1 - max.x, min.z - inside.z0, inside.z1 - max.z)).toBeGreaterThan(9); // clear of its sidewalk
      const floors = (max.y - 0.9) / 2.8;
      expect(Math.abs(floors - Math.round(floors))).toBeGreaterThan(0.01); // no panel block has slipped in
    }
    expect(own).toBeGreaterThan(20);
    // sidewalks: only along the edge, and one connected graph without loose ends
    const ends = new Map<string, number[]>(), key = (p: THREE.Vector3) => `${Math.round(p.x)},${Math.round(p.z)}`;
    world.sidewalks.forEach(({ a, b }, i) => {
      for (const p of [a, b]) {
        ends.set(key(p), [...ends.get(key(p)) ?? [], i]);
        expect([0, 7]).toContain(depth(p));
      }
    });
    for (const list of ends.values()) expect(list.length).toBeGreaterThan(1);
    const seen = new Set([0]), queue = [0];
    for (let i = queue.pop(); i !== undefined; i = queue.pop()) {
      const { a, b } = world.sidewalks[i]!;
      for (const j of [...ends.get(key(a))!, ...ends.get(key(b))!]) if (!seen.has(j)) { seen.add(j); queue.push(j); }
    }
    expect(seen.size).toBe(world.sidewalks.length);
    world.dispose();
  }, 20_000);

  it('rides over every landmark without ending up inside it', () => {
    const world = createWorld(new THREE.Scene()), boxes = world.buildings.map((b) => b.box);
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (const l of LANDMARKS) {
      const mid = new THREE.Vector3((l.x0 + l.x1) / 2, 0, (l.z0 + l.z1) / 2), half = (l.x1 - l.x0) / 2 - 4;
      let high = 0;
      for (let n = 0; n < 16; n++) {
        const b = createBody(world), side = n % 4, o = (rnd() - 0.5) * 2 * half;
        b.stats = { maxSpeed: 20 + (n % 3) * 16, accel: 20, jump: 9, wings: { climb: 9, seconds: 8 } };
        b.pos.set(mid.x + (side < 2 ? (side ? half : -half) : o), 1, mid.z + (side < 2 ? o : side > 2 ? half : -half));
        b.fwd.copy(mid).sub(b.pos).setY(0).normalize();
        let turn = 0;
        for (let i = 0; i < 1500; i++) {
          if (i % 40 === 0) turn = i < 200 ? 0 : (rnd() - 0.5) * 3;
          b.step(1 / 60, { throttle: 1, turn: turn / 60, sprint: n % 2 > 0, jump: rnd() < 0.02, fly: i % 500 > 400 });
          if (boxes.some((box) => box.containsPoint(b.pos))) expect.fail(`${l.id}: ride ${n} is inside a box at step ${i}: ${b.pos.toArray()}`);
          if (landmarkAt(b.pos.x, b.pos.z) === l && b.surf?.box && b.up.y > 0.9) high = Math.max(high, b.pos.y);
        }
      }
      expect(high, l.id).toBeGreaterThan(12); // it did ride on top of it
    }
    world.dispose();
  }, 60_000);

  it('lets the horse in through the castle gate and up the Avas tower', () => {
    const world = createWorld(new THREE.Scene());
    const ride = (x: number, z: number, fx: number, fz: number, until: (p: THREE.Vector3) => boolean) => {
      const b = createBody(world);
      b.stats = { maxSpeed: 20, accel: 15, jump: 8 };
      b.pos.set(x, 1, z); b.fwd.set(fx, 0, fz);
      for (let i = 0; i < 1500 && !until(b.pos); i++) b.step(1 / 60, { throttle: 1, turn: 0, sprint: false, jump: false, fly: false });
      return b;
    };
    const gate = ride(-450, 0, -1, 0, (p) => p.x < -530);
    expect(gate.pos.x).toBeLessThan(-530);
    expect(gate.pos.y).toBeCloseTo(1); // never left the ground
    expect(ride(0, 290, 0, 1, (p) => p.y > 97).pos.y).toBeGreaterThan(97);
    world.dispose();
  }, 20_000);

  it('keeps every plane below the flying ceiling and within a rocket of the street', () => {
    const world = createWorld(new THREE.Scene()), routes = planeRoutes(world.half, [...world.buildings, ...world.scenery]);
    expect(routes).toHaveLength(12);
    for (const { r, y } of routes) {
      expect(y).toBeLessThan(110);
      for (const { box } of [...world.buildings, ...world.scenery]) {
        for (let a = 0; a < 6.28; a += 0.01) if (box.max.y > y && box.distanceToPoint(new THREE.Vector3(Math.cos(a) * r, y, Math.sin(a) * r)) < 8) expect.fail(`the route at ${r} m meets ${JSON.stringify(box)}`);
      }
    }
    world.dispose();
  }, 20_000);

  it('leaves a knocked pedestrian on the roof it lands on, then respawns it on the street', () => {
    const roof = new THREE.Box3(new THREE.Vector3(-50, 0, -50), new THREE.Vector3(50, 2, 50));
    const world: World = {
      buildings: [{ box: roof }], half: 300, spawn: new THREE.Vector3(),
      sidewalks: [{ a: new THREE.Vector3(-60, 0, 60), b: new THREE.Vector3(60, 0, 60) }], update() {}, dispose() {},
    };
    const peds = createPedestrians(new THREE.Scene(), world, 1), ped = peds.list[0]!;
    ped.pos.set(0, 3, 0); // just above the roof
    ped.knock(new THREE.Vector3(8, 0, 0));
    expect(ped.alive).toBe(false);
    for (let t = 0; t < 5; t += 0.05) peds.update(0.05);
    expect(ped.pos.y).toBeCloseTo(2);
    expect(roof.containsPoint(ped.pos)).toBe(true);
    for (let t = 0; t < 14; t += 0.05) peds.update(0.05);
    expect(ped.alive).toBe(true);
    expect(ped.pos.y).toBe(0);
  });
});

describe('rider body where boxes touch', () => {
  it('is not pushed out of a wall into the tower that covers the wall\'s end', () => {
    const boxes = [[-42, 0, 28, -28, 30, 42], [-39, 0, -28, -34, 13, 28]].map(([a, b, c, d, e, f]) => ({
      box: new THREE.Box3(new THREE.Vector3(a, b, c), new THREE.Vector3(d, e, f)),
    }));
    const body = createBody({ buildings: boxes, half: 900 } as unknown as World);
    body.pos.set(-39.93, 5, 26.99); // falling past the inner corner
    body.surf = null;
    body.vel.set(-0.2, 0, -1); // drifting off the tower, so the wall's outer face is not the one it moves into
    body.step(1 / 60, { throttle: 0, turn: 0, sprint: false, jump: false, fly: false });
    expect(boxes.some((b) => b.box.containsPoint(body.pos))).toBe(false);
  });
});
