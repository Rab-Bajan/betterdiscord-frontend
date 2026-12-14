// Lépéshang-felület (135): a meglévő talajlekérdezésekből (szerkezet, felület, törmelékcella, zsák), nem sugárvetésből.
import type { RoadPath, SurfaceKind } from '../../worldTypes';

export type StepSurface = 'asphalt' | 'metal' | 'mud' | 'plastic';

/** H.7 DEFAULT: a debris cell this dense (kg/m²) rustles. */
export const PLASTIC_KG_M2 = 0.5;
export const BAG_STEP_M = 0.6;

export interface StepGround {
  /** On a logistics structure footprint or a raised deck (vehicle bed, walkway). */
  readonly metal: boolean;
  readonly surface: SurfaceKind | null;
  readonly drizzle: boolean;
  readonly road: boolean;
  readonly debrisKgM2: number;
  /** Distance to the nearest ground bag (Infinity: none). */
  readonly bagM: number;
}

/** The four H.7 branches, in order. */
export function stepSurface(g: StepGround): StepSurface {
  if (g.metal) return 'metal';
  if (g.surface === 'mud' || g.surface === 'wet' || g.surface === 'grease' || g.surface === 'acid' || (g.drizzle && !g.road)) return 'mud';
  if (g.debrisKgM2 >= PLASTIC_KG_M2 || g.bagM <= BAG_STEP_M) return 'plastic';
  return 'asphalt';
}

/** Whether (x, z) lies on a paved strip (within half its width of a segment); rail tracks are not paved. */
export function onRoad(roads: readonly RoadPath[], x: number, z: number): boolean {
  for (const road of roads) {
    if (road.kind === 'rail') continue;
    const half = road.width / 2;
    for (let i = 1; i < road.points.length; i++) {
      const a = road.points[i - 1];
      const b = road.points[i];
      if (!a || !b) continue;
      const [ax, az] = a;
      const dx = b[0] - ax;
      const dz = b[1] - az;
      const len2 = dx * dx + dz * dz;
      const t = len2 > 0 ? Math.max(0, Math.min(1, ((x - ax) * dx + (z - az) * dz) / len2)) : 0;
      if (Math.hypot(x - (ax + dx * t), z - (az + dz * t)) <= half) return true;
    }
  }
  return false;
}
