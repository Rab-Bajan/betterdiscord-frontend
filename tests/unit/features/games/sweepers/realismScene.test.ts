// @vitest-environment jsdom
import { describe, it, expect, afterEach } from 'vitest';
import * as THREE from 'three';
import { beginQualitySession } from '../../../../../src/features/games/sweepers/lib/engine/quality';
import { SceneEnvironment, envStale, type EnvKey } from '../../../../../src/features/games/sweepers/lib/world/SceneEnvironment';
import { lightingAt } from '../../../../../src/features/games/sweepers/lib/world/dayNight';
import { DEFAULT_CLOCK } from '../../../../../src/features/games/sweepers/worldTypes';
import { DRAW_CALL_LIMIT, drawBudget, planDraws, worstCaseInput } from '../../../../../src/features/games/sweepers/lib/world/drawPlan';
import { FIGURE_DRAW_CALLS, FIGURE_SHADOW_CASTERS } from '../../../../../src/features/games/sweepers/lib/world/RemotePlayers';
import {
  PHASE_C_DRAW_CALLS, PHASE_D_DRAW_CALLS, PHASE_E_DRAW_CALLS, PHASE_F_DRAW_CALLS, PHASE_G_DRAW_CALLS, PHASE_I_DRAW_CALLS
} from '../../../../../src/features/games/sweepers/lib/engine/SweepersGame';
import { installStubWebGl, type StubDom } from './stubWebGl';

const noon = lightingAt(DEFAULT_CLOCK, DEFAULT_CLOCK.daylightMs / 2);
const clear = { from: 'clear', to: 'clear', t: 1 } as const;

describe('realism scene (Phase 1)', () => {
  let stub: StubDom | null = null;
  afterEach(() => {
    stub?.restore();
    stub = null;
    beginQualitySession('medium');
  });

  it('low adds no sky and no environment map; medium adds exactly one sky mesh', () => {
    beginQualitySession('low');
    const low = new THREE.Scene();
    const envLow = new SceneEnvironment(low);
    envLow.apply(noon, clear);
    expect(low.getObjectByName('sky')).toBeUndefined();
    expect(low.environment).toBeNull();
    expect(envLow.sun.shadow.mapSize.x).toBe(2048);

    beginQualitySession('medium');
    const med = new THREE.Scene();
    const envMed = new SceneEnvironment(med);
    envMed.apply(noon, clear);
    expect(med.children.length).toBe(low.children.length + 1);
    const sky = med.getObjectByName('sky');
    expect(sky).toBeInstanceOf(THREE.Mesh);
    expect(sky?.castShadow).toBe(false);
    envMed.dispose();
    expect(med.getObjectByName('sky')).toBeUndefined();
    envLow.dispose();
  });

  it('the environment map regenerates at most once a second, and again when the weather changes', () => {
    stub = installStubWebGl();
    const renderer = new THREE.WebGLRenderer({ canvas: document.createElement('canvas') });
    const scene = new THREE.Scene();
    const env = new SceneEnvironment(scene);
    env.apply(noon, clear);
    env.updateEnvironment(renderer, 0);
    expect(env.envRegenerations).toBe(1);
    expect(scene.environment).not.toBeNull();
    // the sky moves every frame (dawn), but the map follows at most once a second
    for (let t = 16; t < 1000; t += 16) {
      env.apply(lightingAt(DEFAULT_CLOCK, t * 1000), clear);
      env.updateEnvironment(renderer, t);
    }
    expect(env.envRegenerations).toBe(1);
    // a moved sky regenerates once the second is up; an unchanged one never does
    const dawn = lightingAt(DEFAULT_CLOCK, 30_000);
    env.apply(dawn, clear);
    env.updateEnvironment(renderer, 5000);
    env.updateEnvironment(renderer, 7000);
    expect(env.envRegenerations).toBe(2);
    env.apply(dawn, { from: 'clear', to: 'smog', t: 0.5 });
    env.updateEnvironment(renderer, 9000);
    expect(env.envRegenerations).toBe(3);
    env.dispose();
    renderer.dispose();
  });

  it('staleness thresholds: sun 2°, colour 0.02, weather 0.05', () => {
    const key: EnvKey = { sun: [0, 1, 0], colors: [0.5, 0.5, 0.5], weather: 0 };
    expect(envStale(null, key)).toBe(true);
    expect(envStale(key, { ...key })).toBe(false);
    const tilt = (deg: number): EnvKey => ({ ...key, sun: [Math.sin((deg * Math.PI) / 180), Math.cos((deg * Math.PI) / 180), 0] });
    expect(envStale(key, tilt(1.5))).toBe(false);
    expect(envStale(key, tilt(2.5))).toBe(true);
    expect(envStale(key, { ...key, colors: [0.5, 0.515, 0.5] })).toBe(false);
    expect(envStale(key, { ...key, colors: [0.5, 0.525, 0.5] })).toBe(true);
    expect(envStale(key, { ...key, weather: 0.06 })).toBe(true);
  });

  it('the worst-case budget with the sky dome stays under 400', () => {
    const plan = planDraws(worstCaseInput());
    expect(plan.statics.some((s) => s.name === 'sky' && !s.castShadow)).toBe(true);
    const players = 16;
    const budget = drawBudget(plan, players * FIGURE_DRAW_CALLS + PHASE_C_DRAW_CALLS + PHASE_D_DRAW_CALLS + PHASE_E_DRAW_CALLS + PHASE_F_DRAW_CALLS + PHASE_G_DRAW_CALLS + PHASE_I_DRAW_CALLS, players * FIGURE_SHADOW_CASTERS);
    expect(budget.total).toBeLessThanOrEqual(DRAW_CALL_LIMIT);
  });
});
