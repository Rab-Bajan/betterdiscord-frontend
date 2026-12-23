import * as THREE from 'three';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { createPedestrians } from '../../../../src/features/games/rider/lib/peds';
import { createWorld } from '../../../../src/features/games/rider/lib/world';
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
