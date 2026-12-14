// A robotok tükre (G.5): sorok id szerint, interpolációs puffer (mint a távoli játékosok), a frissítések
// eseményei (riasztás, akadály felfutó éle, ürítés kezdete) és a szoba fejlesztésbitjei. Tiszta kód.
import { InterpolationBuffer, type Pose } from '../net/interpolation';
import { S_UNLOADING } from './tables';
import type { Robot, RobotAlert, RobotInit, RobotUpdate } from '../../robotTypes';

export interface RobotEvents {
  readonly alerts: readonly (RobotAlert & { readonly row: Robot })[];
  /** Rows whose blocked flag just rose (beep). */
  readonly blocked: readonly Robot[];
  /** Rows that just entered UNLOADING (dock suction). */
  readonly unloading: readonly Robot[];
  /** Rows whose noHopper / tether flag just rose (toasts). */
  readonly noHopper: readonly Robot[];
  readonly tether: readonly Robot[];
}

export class RobotStore {
  readonly rows = new Map<number, Robot>();
  upg = 0;
  readonly #buffers = new Map<number, InterpolationBuffer>();

  applyInit(init: RobotInit, serverTime: number): void {
    this.rows.clear();
    this.#buffers.clear();
    this.upg = init.upg;
    for (const r of init.rows) this.#set(r, serverTime);
  }

  applyUpdate(u: RobotUpdate): RobotEvents {
    const blocked: Robot[] = [];
    const unloading: Robot[] = [];
    const noHopper: Robot[] = [];
    const tether: Robot[] = [];
    for (const r of u.rows) {
      const prev = this.rows.get(r.id);
      if (r.blocked && !prev?.blocked) blocked.push(r);
      if (r.state === S_UNLOADING && prev?.state !== S_UNLOADING) unloading.push(r);
      if (r.noHopper && !prev?.noHopper) noHopper.push(r);
      if (r.tether && !prev?.tether) tether.push(r);
      this.#set(r, u.t);
    }
    if (u.upg !== null) this.upg = u.upg;
    const alerts = u.alerts.flatMap((a) => {
      const row = this.rows.get(a.id);
      return row ? [{ ...a, row }] : [];
    });
    return { alerts, blocked, unloading, noHopper, tether };
  }

  #set(r: Robot, t: number): void {
    this.rows.set(r.id, r);
    let buf = this.#buffers.get(r.id);
    if (!buf) {
      buf = new InterpolationBuffer();
      this.#buffers.set(r.id, buf);
    }
    buf.push({ t, x: r.x, y: 0, z: r.z, rotY: r.rotY });
  }

  /** Interpolated pose, the last row's pose before two samples exist. */
  pose(id: number, serverNow: number): Pose | null {
    const row = this.rows.get(id);
    if (!row) return null;
    return this.#buffers.get(id)?.sample(serverNow) ?? { x: row.x, y: 0, z: row.z, rotY: row.rotY };
  }

  /** Robots per type (shop caps). */
  countOf(type: number): number {
    let n = 0;
    for (const r of this.rows.values()) if (r.type === type) n += 1;
    return n;
  }

  /** Docks with a robot assigned. */
  get usedDocks(): Set<number> {
    return new Set([...this.rows.values()].map((r) => r.dock).filter((d) => d !== 0));
  }
}
