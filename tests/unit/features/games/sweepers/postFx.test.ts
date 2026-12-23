// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import * as THREE from 'three';
import { beginQualitySession, type SweepersQuality } from '../../../../../src/features/games/sweepers/lib/engine/quality';
import { SweepersRenderer } from '../../../../../src/features/games/sweepers/lib/engine/SweepersRenderer';
import { GLOW_GAIN } from '../../../../../src/features/games/sweepers/lib/engine/PostFx';
import { SceneEnvironment } from '../../../../../src/features/games/sweepers/lib/world/SceneEnvironment';
import { lightingAt } from '../../../../../src/features/games/sweepers/lib/world/dayNight';
import { DEFAULT_CLOCK } from '../../../../../src/features/games/sweepers/worldTypes';
import { DRAW_CALL_LIMIT, POSTFX_DRAW_CALLS, drawBudget, planDraws, worstCaseInput } from '../../../../../src/features/games/sweepers/lib/world/drawPlan';
import { FIGURE_DRAW_CALLS, FIGURE_SHADOW_CASTERS } from '../../../../../src/features/games/sweepers/lib/world/RemotePlayers';
import {
  PHASE_C_DRAW_CALLS, PHASE_D_DRAW_CALLS, PHASE_E_DRAW_CALLS, PHASE_F_DRAW_CALLS, PHASE_G_DRAW_CALLS, PHASE_I_DRAW_CALLS
} from '../../../../../src/features/games/sweepers/lib/engine/SweepersGame';
import { installStubWebGl, type StubDom } from './stubWebGl';

const noon = lightingAt(DEFAULT_CLOCK, DEFAULT_CLOCK.daylightMs / 2);
const clear = { from: 'clear', to: 'clear', t: 1 } as const;
const glow = new THREE.MeshBasicMaterial({ color: 0x808080, toneMapped: false });

/** One frame of a small scene (environment, a lit box, a glow box) through the game's renderer at `q`. */
function frame(q: SweepersQuality): { sr: SweepersRenderer; env: SceneEnvironment; programs: string[]; calls: number } {
  beginQualitySession(q);
  const sr = new SweepersRenderer(document.createElement('div'));
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(75, 1, 0.1, 900);
  const env = new SceneEnvironment(scene);
  env.apply(noon, clear);
  scene.add(new THREE.Mesh(new THREE.BoxGeometry(), new THREE.MeshStandardMaterial()), new THREE.Mesh(new THREE.BoxGeometry(), glow));
  sr.resize(camera);
  sr.beginFrame();
  sr.render(scene, camera);
  const programs = (sr.renderer.info.programs ?? []).map((p) => p.name).sort();
  return { sr, env, programs, calls: sr.drawCalls };
}

describe('post pipeline (p2 render)', () => {
  let stub: StubDom | null = null;
  afterEach(() => {
    stub?.restore();
    stub = null;
    beginQualitySession('medium');
  });

  it('the composer exists only on high / ultra and costs exactly POSTFX_DRAW_CALLS', () => {
    stub = installStubWebGl();
    const counts: Partial<Record<SweepersQuality, number>> = {};
    for (const q of ['low', 'medium', 'high', 'ultra'] as const) {
      const { sr, env, calls } = frame(q);
      expect(sr.fx !== null).toBe(q === 'high' || q === 'ultra');
      counts[q] = calls;
      env.dispose();
      sr.dispose();
    }
    // same scene: medium = low + the sky dome; high / ultra = medium + the full-screen passes
    expect(counts.medium).toBe(counts.low! + 1);
    expect(counts.high).toBe(counts.medium! + POSTFX_DRAW_CALLS);
    expect(counts.ultra).toBe(counts.high);
  });

  it('low keeps today\'s program set: no post / sky programs, and a high session leaves no trace', () => {
    stub = installStubWebGl();
    const before = frame('low');
    expect(before.programs.some((n) => /postfx|sky|GTAO|Bloom|Luminosity/i.test(n))).toBe(false);
    expect(glow.color.getHex()).toBe(0x808080);
    before.env.dispose();
    before.sr.dispose();

    const high = frame('high');
    expect(high.programs.some((n) => n.includes('postfx'))).toBe(true);
    // glow is lifted into HDR while the pipeline runs and given back on dispose (AssetCache keeps materials)
    expect(glow.color.r).toBeCloseTo(new THREE.Color(0x808080).r * GLOW_GAIN, 5);
    high.env.dispose();
    high.sr.dispose();
    expect(glow.color.getHex()).toBe(0x808080);

    const after = frame('low');
    expect(after.programs).toEqual(before.programs);
    after.env.dispose();
    after.sr.dispose();
  });

  it('dispose frees every post-pipeline texture and geometry (no leak on re-entry)', () => {
    stub = installStubWebGl();
    for (const q of ['high', 'ultra'] as const) {
      beginQualitySession(q);
      const sr = new SweepersRenderer(document.createElement('div'));
      const scene = new THREE.Scene();
      const camera = new THREE.PerspectiveCamera();
      sr.resize(camera);
      const memory = sr.renderer.info.memory;
      const base = { textures: memory.textures, geometries: memory.geometries };
      sr.render(scene, camera);
      sr.render(scene, camera);
      expect(memory.textures).toBeGreaterThan(base.textures);
      sr.fx!.dispose();
      expect({ textures: memory.textures, geometries: memory.geometries }).toEqual(base);
      sr.fx = null;
      sr.dispose();
    }
  });

  it('the worst-case budget with the post passes stays under 400', () => {
    const plan = planDraws(worstCaseInput());
    const players = 16;
    const budget = drawBudget(plan, players * FIGURE_DRAW_CALLS + PHASE_C_DRAW_CALLS + PHASE_D_DRAW_CALLS + PHASE_E_DRAW_CALLS + PHASE_F_DRAW_CALLS + PHASE_G_DRAW_CALLS + PHASE_I_DRAW_CALLS + POSTFX_DRAW_CALLS, players * FIGURE_SHADOW_CASTERS);
    expect(POSTFX_DRAW_CALLS).toBeLessThanOrEqual(16);
    expect(budget.total).toBeLessThanOrEqual(DRAW_CALL_LIMIT);
  });
});
