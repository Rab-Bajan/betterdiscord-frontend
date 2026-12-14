import { describe, it, expect, afterEach } from 'vitest';
import * as THREE from 'three';
import { beginQualitySession } from '../../../../../src/features/games/sweepers/lib/engine/quality';
import { PBR, PartsBuilder, type PbrPreset } from '../../../../../src/features/games/sweepers/lib/world/geometryKit';
import { groundMaterial, litMaterial, panelMaterial, rustMaterial } from '../../../../../src/features/games/sweepers/lib/world/materials';
import { BUILDING_ARCHETYPES, PROP_ARCHETYPES } from '../../../../../src/features/games/sweepers/lib/world/archetypes';

const programKey = (m: THREE.Material): string => m.customProgramCacheKey();

describe('realism materials (Phase 1)', () => {
  afterEach(() => {
    beginQualitySession('medium');
  });

  it('every vertex carries the part preset, and the merge keeps it', () => {
    const g = new PartsBuilder()
      .box(1, 1, 1, 0xff0000, { pbr: 'glass' })
      .cyl(0.5, 0.5, 1, 0x00ff00)
      .sphere(0.3, 0x0000ff, { pbr: 'chrome' })
      .build();
    const pbr = g.getAttribute('pbr');
    const n = g.getAttribute('position').count;
    expect(pbr.count).toBe(n);
    expect([pbr.getX(0), pbr.getY(0), pbr.getZ(0)]).toEqual([...PBR.glass].map((v) => Math.fround(v)));
    expect([pbr.getX(n - 1), pbr.getY(n - 1), pbr.getZ(n - 1)]).toEqual([...PBR.chrome].map((v) => Math.fround(v)));
    // the builder's colour mapping tags untagged parts; an explicit tag wins
    const byColor = new PartsBuilder((c) => (c === 0x123456 ? 'rubber' : 'default')).box(1, 1, 1, 0x123456).box(1, 1, 1, 0x123456, { pbr: 'steel' }).build();
    expect(byColor.getAttribute('pbr').getY(0)).toBe(0);
    expect(byColor.getAttribute('pbr').getX(0)).toBe(Math.fround(PBR.rubber[0]));
    expect(byColor.getAttribute('pbr').getY(byColor.getAttribute('position').count - 1)).toBe(Math.fround(PBR.steel[1]));
  });

  it('a preset never changes the geometry (same vertices as an untagged build)', () => {
    const plain = new PartsBuilder().box(1, 2, 3, 0x888888).cyl(0.2, 0.3, 1, 0x888888, {}, 12).build().getAttribute('position').count;
    for (const preset of Object.keys(PBR) as PbrPreset[]) {
      const tagged = new PartsBuilder().box(1, 2, 3, 0x888888, { pbr: preset }).cyl(0.2, 0.3, 1, 0x888888, { pbr: preset }, 12).build();
      expect(tagged.getAttribute('position').count).toBe(plain);
    }
    // every archetype part builds with the attribute on every vertex
    for (const a of [...Object.values(BUILDING_ARCHETYPES), ...Object.values(PROP_ARCHETYPES)]) {
      for (const part of a.parts) {
        const g = part.geometry();
        expect(g.getAttribute('pbr')?.count).toBe(g.getAttribute('position').count);
      }
    }
  });

  it('low keeps today\'s materials; medium gets the SW_PBR variants under other cache keys', () => {
    beginQualitySession('low');
    const low = { lit: litMaterial(), rust: rustMaterial(), panel: panelMaterial(), ground: groundMaterial('road') };
    beginQualitySession('medium');
    const med = { lit: litMaterial(), rust: rustMaterial(), panel: panelMaterial(), ground: groundMaterial('road') };
    for (const k of ['lit', 'rust', 'panel', 'ground'] as const) {
      expect(low[k]).not.toBe(med[k]);
      expect(low[k].defines?.SW_PBR).toBeUndefined();
      expect(med[k].defines?.SW_PBR).toBe('');
      expect(med[k].defines?.STANDARD).toBe('');
      expect(programKey(low[k])).not.toBe(programKey(med[k]));
    }
    // low lit is the plain pre-realism material: no shader hook at all
    expect(low.lit.onBeforeCompile).toBe(THREE.Material.prototype.onBeforeCompile);
    expect(litMaterial()).toBe(med.lit); // cached per variant
  });
});
