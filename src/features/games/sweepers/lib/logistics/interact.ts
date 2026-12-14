// E sorrendje (D.7, E.7) és a zsákkötés 1,2 s-os animációja (Q). Tiszta kód.

export type Interaction =
  | { readonly kind: 'free'; readonly id: number }
  | { readonly kind: 'clearJam'; readonly id: number }
  | { readonly kind: 'grease'; readonly id: number; readonly point: number }
  | { readonly kind: 'pickup'; readonly id: number }
  | { readonly kind: 'load'; readonly id: number }
  | { readonly kind: 'refuel'; readonly id: number }
  | { readonly kind: 'enter'; readonly id: number; readonly seat: number }
  | { readonly kind: 'crane' }
  | { readonly kind: 'generator' }
  | { readonly kind: 'office' }
  | { readonly kind: 'kiosk' }
  | null;

export const JAM_REACH_M = 2;
export const BAG_REACH_M = 2;
export const CRANE_REACH_M = 2.5;
export const OFFICE_REACH_M = 8;
export const GENERATOR_REACH_M = 3;

export interface InteractCandidates {
  /** Phase G (G.7): a jammed / stuck / dead robot within reach; first in the E order. */
  readonly free?: number | null;
  /** Nearest jammed junction (distance to its footprint). */
  readonly jam: { readonly id: number; readonly d: number } | null;
  /** A broom (tools 0–3) is in hand. */
  readonly broom: boolean;
  /** Nearest ungreased service point of a smoking machine within reach (E.7), or null. */
  readonly grease?: { readonly id: number; readonly point: number } | null;
  /** Nearest pickable bag. */
  readonly bag: { readonly id: number; readonly d: number } | null;
  /** Phase F (F.7): a bed within reach while carrying, a filler neck while holding a can, a free vehicle. */
  readonly load?: number | null;
  readonly refuel?: number | null;
  readonly enter?: { readonly id: number; readonly seat: number } | null;
  /** A jerry can in hand: bag pickup would be refused `handsFull` (F.2). */
  readonly can?: boolean;
  readonly craneD: number;
  /** Distance to the generator landmark (Infinity without the economy). */
  readonly generatorD?: number;
  readonly officeD: number;
  readonly kiosk: boolean;
}

/** G.7 + E.7 + F.7: free a robot → jam (with a broom) → grease point → bag → bed load → refuel → enter → crane console → generator → office → kiosk. */
export function chooseInteraction(c: InteractCandidates): Interaction {
  if (typeof c.free === 'number') return { kind: 'free', id: c.free };
  if (c.jam && c.broom && c.jam.d <= JAM_REACH_M) return { kind: 'clearJam', id: c.jam.id };
  if (c.grease) return { kind: 'grease', id: c.grease.id, point: c.grease.point };
  if (c.bag && c.bag.d <= BAG_REACH_M && !c.can) return { kind: 'pickup', id: c.bag.id };
  if (typeof c.load === 'number') return { kind: 'load', id: c.load };
  if (typeof c.refuel === 'number') return { kind: 'refuel', id: c.refuel };
  if (c.enter) return { kind: 'enter', id: c.enter.id, seat: c.enter.seat };
  if (c.craneD <= CRANE_REACH_M) return { kind: 'crane' };
  if ((c.generatorD ?? Infinity) <= GENERATOR_REACH_M) return { kind: 'generator' };
  if (c.officeD <= OFFICE_REACH_M) return { kind: 'office' };
  return c.kiosk ? { kind: 'kiosk' } : null;
}

export const TIE_MS = 1200;
/** Moving farther than this from the start cancels the tie. */
export const TIE_CANCEL_M = 0.5;

/** Q starts the tie; it is sent at its end. Moving > 0.5 m, a tool use or a switch cancels it (D.7). */
export class TieAnimation {
  #start: { readonly x: number; readonly z: number; readonly at: number; readonly tier: number } | null = null;

  get active(): boolean {
    return this.#start !== null;
  }

  /** 0..1 progress (HUD). */
  progress(now: number): number {
    return this.#start ? Math.min(1, (now - this.#start.at) / TIE_MS) : 0;
  }

  start(x: number, z: number, tier: number, now: number): void {
    this.#start = { x, z, at: now, tier };
  }

  cancel(): boolean {
    const was = this.#start !== null;
    this.#start = null;
    return was;
  }

  /** Per frame: the tier to send when the tie completes, 'cancelled' when it moved too far, else null. */
  update(x: number, z: number, now: number): number | 'cancelled' | null {
    const s = this.#start;
    if (!s) return null;
    if (Math.hypot(x - s.x, z - s.z) > TIE_CANCEL_M) {
      this.#start = null;
      return 'cancelled';
    }
    if (now - s.at < TIE_MS) return null;
    this.#start = null;
    return s.tier;
  }
}
