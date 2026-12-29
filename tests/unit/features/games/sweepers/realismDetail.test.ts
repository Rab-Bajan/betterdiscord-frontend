import { describe, it, expect, afterEach } from 'vitest';
import * as THREE from 'three';
import { beginQualitySession } from '../../../../../src/features/games/sweepers/lib/engine/quality';
import { PartsBuilder, chamferBox } from '../../../../../src/features/games/sweepers/lib/world/geometryKit';
import { WORLD_UNIFORMS, groundMaterial, litMaterial, panelMaterial, resetWorldUniforms, rustMaterial } from '../../../../../src/features/games/sweepers/lib/world/materials';
import { BUILDING_ARCHETYPES, PROP_ARCHETYPES } from '../../../../../src/features/games/sweepers/lib/world/archetypes';
import { ATLAS_SIZE, DETAIL_LAYERS, WHITE_UV, decalAtlasData, detailLayerData, detailLayerSize } from '../../../../../src/features/games/sweepers/lib/world/detailTextures';
import { WorldBuilder } from '../../../../../src/features/games/sweepers/lib/world/WorldBuilder';
import { SPOT_SHADOW_LIGHTS, planDraws, planInputOf } from '../../../../../src/features/games/sweepers/lib/world/drawPlan';
import { groupMeshName } from '../../../../../src/features/games/sweepers/lib/world/InstancedWorld';
import { avatarGeometry } from '../../../../../src/features/games/sweepers/lib/world/avatarRig';
import { VehicleRenderer } from '../../../../../src/features/games/sweepers/lib/vehicles/VehicleRenderer';
import { VEHICLE } from '../../../../../src/features/games/sweepers/lib/vehicles/tables';
import { RobotRenderer } from '../../../../../src/features/games/sweepers/lib/robots/RobotRenderer';
import { ROBOT_TYPES } from '../../../../../src/features/games/sweepers/lib/robots/tables';
import { DebrisWorld } from '../../../../../src/features/games/sweepers/lib/debris/DebrisWorld';
import { MAX_DEBRIS_INSTANCES } from '../../../../../src/features/games/sweepers/lib/debris/DebrisRenderer';
import { LIFE_COUNTS } from '../../../../../src/features/games/sweepers/lib/world/ambient/traffic';
import { busGeometry, carGeometry, pedGeometry, tramGeometry } from '../../../../../src/features/games/sweepers/lib/world/ambient/lifeModels';
import { Grass, MAX_TUFTS } from '../../../../../src/features/games/sweepers/lib/world/ambient/grass';
import { realInit } from './fixtures';
import { lowShaderHash } from './lowShaderProbe';

const tris = (g: THREE.BufferGeometry): number => (g.index ? g.index.count : g.getAttribute('position').count) / 3;
const ALL_ARCHETYPES = [...Object.values(BUILDING_ARCHETYPES), ...Object.values(PROP_ARCHETYPES)];

describe('realism detail (Phase 2, high/ultra)', () => {
  afterEach(() => {
    beginQualitySession('medium');
    resetWorldUniforms();
  });

  it('low compiles byte-identical shaders to the pre-realism build (fingerprint pinned at 5c33953)', () => {
    expect(lowShaderHash()).toBe('e8a303a969d5eee9:64547');
  });

  it('low geometry is the same whatever the session quality (detail lives under separate .hi keys)', () => {
    for (const a of ALL_ARCHETYPES) {
      for (const part of a.parts) {
        beginQualitySession('low');
        const low = part.geometry().getAttribute('position').array;
        beginQualitySession('ultra');
        expect(part.geometry().getAttribute('position').array).toEqual(low);
      }
    }
    // the non-detail avatar keeps its pre-realism size (1142 triangles at 5c33953)
    expect(tris(avatarGeometry(0xff7a1a))).toBe(1142);
  });

  it('detail builds carry pbr and atlas UVs on every vertex; the avatar merge keeps pbr', () => {
    for (const a of ALL_ARCHETYPES) {
      for (const part of a.parts) {
        const g = part.detail(a.nominal);
        const n = g.getAttribute('position').count;
        expect(g.getAttribute('pbr')?.count).toBe(n);
        expect(g.getAttribute('uv')?.count).toBe(n);
      }
    }
    for (const hi of [false, true]) {
      const g = avatarGeometry(0xff7a1a, hi);
      expect(g.getAttribute('pbr')?.count).toBe(g.getAttribute('position').count);
    }
    // untextured parts sample the white block, brick carries its layer code in pbr.z (wear + 1)
    const g = new PartsBuilder(() => 'default', { detail: true }).box(1, 1, 1, 0xffffff).box(1, 1, 1, 0xffffff, { pbr: 'brick' }).build();
    expect([g.getAttribute('uv').getX(0), g.getAttribute('uv').getY(0)]).toEqual(WHITE_UV.map((v) => Math.fround(v)));
    const z = g.getAttribute('pbr').getZ(g.getAttribute('position').count - 1);
    expect(Math.floor(z)).toBe(DETAIL_LAYERS.indexOf('brick') + 1);
    expect(z - Math.floor(z)).toBeCloseTo(0.6, 5);
  });

  it('a chamfered box keeps its size and costs 44 triangles', () => {
    const g = chamferBox(2, 1, 0.5, 0.05, 0.05, 0.05);
    g.computeBoundingBox();
    const size = g.boundingBox?.getSize(new THREE.Vector3());
    expect(size?.toArray().map((v) => Math.round(v * 1000) / 1000)).toEqual([2, 1, 0.5]);
    expect(tris(g)).toBe(44);
  });

  it('high gets the SW_DETAIL variants (atlas map, alpha test) under their own keys; medium never does', () => {
    beginQualitySession('medium');
    const med = [litMaterial(true), rustMaterial(true), panelMaterial(true), groundMaterial('road')];
    for (const m of med) expect(m.defines?.SW_DETAIL).toBeUndefined();
    expect(litMaterial(true)).toBe(litMaterial());
    beginQualitySession('high');
    const hi = [litMaterial(true), rustMaterial(true), panelMaterial(true), groundMaterial('road')];
    hi.forEach((m, i) => {
      expect(m.defines?.SW_DETAIL).toBe('');
      expect(m.customProgramCacheKey()).not.toBe(med[i]?.customProgramCacheKey());
    });
    const lit = hi[0] as THREE.MeshStandardMaterial;
    expect(lit.map).not.toBeNull();
    expect(lit.alphaTest).toBe(0.5);
    expect(litMaterial(false)).not.toBe(lit); // the mid tier keeps the plain pbr variant
  });

  it('weather hooks: shared uniforms, default 0, reset to 0, wired into the medium+ shaders only', () => {
    WORLD_UNIFORMS.uRainIntensity.value = 0.7;
    WORLD_UNIFORMS.uSnowCover.value = 0.4;
    resetWorldUniforms();
    expect(WORLD_UNIFORMS.uRainIntensity.value).toBe(0);
    expect(WORLD_UNIFORMS.uSnowCover.value).toBe(0);
    beginQualitySession('medium');
    for (const m of [litMaterial(), rustMaterial(), panelMaterial(), groundMaterial('road')]) {
      const shader = { vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader, uniforms: {} as Record<string, THREE.IUniform> };
      m.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer);
      expect(shader.fragmentShader).toContain('uSnowCover');
      expect(shader.uniforms.uRainIntensity).toBe(WORLD_UNIFORMS.uRainIntensity);
      expect(shader.uniforms.uSnowCover).toBe(WORLD_UNIFORMS.uSnowCover);
    }
  });

  it('snow never covers litter or held tools, and lies thinner on dirty ground', () => {
    beginQualitySession('medium');
    const text = (m: THREE.Material): string => {
      const shader = { vertexShader: THREE.ShaderLib.physical.vertexShader, fragmentShader: THREE.ShaderLib.physical.fragmentShader, uniforms: {} };
      m.onBeforeCompile(shader as unknown as THREE.WebGLProgramParametersWithUniforms, undefined as unknown as THREE.WebGLRenderer);
      return shader.fragmentShader;
    };
    for (const m of new DebrisWorld(() => 0).renderer.meshes.values()) expect(text(m.material as THREE.Material)).toContain('swSnow = 0.0 *');
    expect(text(litMaterial())).toContain('swSnow = uSnowCover *');
    expect(text(groundMaterial('road'))).toContain('uSnowCover * mix(0.25, 0.7, swClean)');
  });

  it('texture budget: the layer array and atlas fit 64 MB on ultra (with mips) and generate deterministically', () => {
    const bytes = (w: number, h: number, depth: number): number => w * h * depth * 4 * (4 / 3);
    beginQualitySession('high');
    const high = detailLayerSize();
    beginQualitySession('ultra');
    const ultra = detailLayerSize();
    expect(high).toBeLessThanOrEqual(ultra);
    expect(ultra).toBeLessThanOrEqual(4096);
    expect(bytes(ultra, ultra, DETAIL_LAYERS.length) + bytes(ATLAS_SIZE, ATLAS_SIZE, 1)).toBeLessThanOrEqual(64 * 1024 * 1024);
    const small = detailLayerData(16);
    expect(small.length).toBe(16 * 16 * 4 * DETAIL_LAYERS.length);
    expect(detailLayerData(16)).toEqual(small);
    const atlas = decalAtlasData();
    // the white block is opaque white; the leaf region has transparent texels between the leaves
    expect([...atlas.slice(((ATLAS_SIZE - 2) * ATLAS_SIZE + 2) * 4, ((ATLAS_SIZE - 2) * ATLAS_SIZE + 2) * 4 + 4)]).toEqual([255, 255, 255, 255]);
    let clear = 0;
    for (let y = ATLAS_SIZE / 2; y < ATLAS_SIZE; y++) for (let x = ATLAS_SIZE / 2; x < ATLAS_SIZE; x++) if (atlas[(y * ATLAS_SIZE + x) * 4 + 3] === 0) clear += 1;
    expect(clear).toBeGreaterThan(0);
    expect(clear).toBeLessThan((ATLAS_SIZE / 2) ** 2);
  });

  it('high: the real layout builds the same planned groups (no extra draws); near meshes use the .hi geometry', () => {
    beginQualitySession('high');
    const init = realInit();
    const world = new WorldBuilder(new THREE.Scene());
    world.load(init.layout, init.hexes, init.unlockedDistricts);
    const plan = planDraws(planInputOf(init.layout));
    expect(world.instancedMeshes.map((m) => m.name).sort()).toEqual([...plan.instanced.map(groupMeshName), 'impostors.far'].sort());
    const near = world.instancedMeshes.find((m) => m.name === 'panel10.trim.near');
    const mid = world.instancedMeshes.find((m) => m.name === 'panel10.trim.mid');
    expect(near && mid && tris(near.geometry) > tris(mid.geometry)).toBe(true);
    world.dispose();
  });

  it('high worst case stays ≤ 1.5 M triangles over all passes (main + sun + lamp shadows)', () => {
    beginQualitySession('high');
    const init = realInit();
    const scene = new THREE.Scene();
    const world = new WorldBuilder(scene);
    world.load(init.layout, init.hexes, [0, 1, 2, 3, 4, 5]);
    const passes = (castShadow: boolean): number => (castShadow ? 2 + SPOT_SHADOW_LIGHTS : 1);
    // dynamic objects at their caps: vehicles, robots, 16 avatars (casters), debris at the instance cap
    const vehicles = new VehicleRenderer();
    const robots = new RobotRenderer();
    const debris = new DebrisWorld(() => 0);
    const vehicleTris = Math.max(...vehicles.bodies.map((b) => tris(b.geometry))) * VEHICLE.cap + tris(vehicles.wheels.geometry) * vehicles.wheels.instanceMatrix.count;
    const robotTris = robots.bodies.reduce((s, m, i) => s + tris(m.geometry) * (ROBOT_TYPES[i]?.cap ?? 0), 0);
    const avatarTris = tris(avatarGeometry(0xff7a1a, true)) * 16 * passes(true);
    // debris at its instance cap with the kinds evenly mixed (main pass only, debris casts no shadow)
    const kinds = [...debris.renderer.meshes.values()];
    const debrisTris = Math.round((kinds.reduce((s, m) => s + tris(m.geometry), 0) / kinds.length) * MAX_DEBRIS_INSTANCES);
    expect(kinds.every((m) => !m.castShadow)).toBe(true);
    // every car, bus, tram and walker, and a full disc of grass (none cast shadows)
    const lifeTris = tris(carGeometry()) * LIFE_COUNTS.full.car + tris(busGeometry()) * LIFE_COUNTS.full.bus + tris(tramGeometry()) * LIFE_COUNTS.full.tram + tris(pedGeometry()) * LIFE_COUNTS.full.ped + tris(new Grass(init.layout, () => 0).mesh.geometry) * MAX_TUFTS;
    const dynamic = vehicleTris + robotTris + avatarTris + debrisTris + lifeTris;
    let worst = 0;
    const cam = new THREE.PerspectiveCamera(75, 16 / 9, 0.1, 900);
    const spots = [...init.layout.buildings.map((b) => [b.x, b.z] as const), [0, 0] as const];
    for (const [x, z] of spots) {
      for (const yaw of [0, Math.PI / 2, Math.PI, -Math.PI / 2]) {
        cam.position.set(x + 6, 2, z + 6);
        cam.rotation.set(0, yaw, 0);
        cam.updateMatrixWorld();
        world.update({ camera: cam, timeSec: 0, now: 0, night: 1, lampsOn: true });
        let sum = 0;
        scene.traverseVisible((o) => {
          if (o instanceof THREE.InstancedMesh) sum += tris(o.geometry) * o.count * passes(o.castShadow);
          else if (o instanceof THREE.Mesh) sum += tris(o.geometry) * passes(o.castShadow);
        });
        worst = Math.max(worst, sum);
      }
    }
    const total = worst + dynamic;
    console.info(`high worst case: world ${worst}, vehicles ${vehicleTris}, robots ${robotTris}, avatars ${avatarTris}, city life ${lifeTris}, debris ${debrisTris} (${kinds.map((m) => `${m.name}:${tris(m.geometry)}`).join(" ")}), total ${total}`);
    expect(total).toBeLessThanOrEqual(1_500_000);
    world.dispose();
    vehicles.dispose();
  });
});
