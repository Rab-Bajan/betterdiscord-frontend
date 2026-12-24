import { describe, expect, it } from 'vitest';
import { createBody, type Body } from '../../../../src/features/games/rider/lib/body';
import { NO_BOOST, TOP_SPEED, mixBoosts, type Boost } from '../../../../src/features/games/rider/lib/boost';
import { HORSES } from '../../../../src/features/games/rider/lib/shop';

const DT = 1 / 60;
const body = (boost: Partial<Boost> = {}, stats = HORSES[0]!) => {
  const b = createBody({ buildings: [], half: 5000 });
  b.stats = stats;
  b.boost = mixBoosts(boost);
  b.pos.set(0, b.H, 0);
  return b;
};
const step = (b: Body, secs: number, inp = {}) => {
  for (let t = 0; t < secs; t += DT) b.step(DT, { throttle: 1, turn: 0, sprint: false, jump: false, fly: false, ...inp });
  return b;
};

describe('rider boosts', () => {
  it('multiplies the parts key by key', () => {
    expect(mixBoosts()).toEqual(NO_BOOST);
    expect(mixBoosts({ speed: 1.5, pay: 2 }, {}, { speed: 2 })).toEqual({ ...NO_BOOST, speed: 3, pay: 2 });
    expect(NO_BOOST.speed).toBe(1);
  });

  it('raises the top speed, but never above the cap, sprint included', () => {
    const fastest = HORSES.at(-1)!;
    expect(step(body({ speed: 1.2 }), 10).s).toBeCloseTo(14 * 1.2);
    expect(step(body({}, fastest), 10, { sprint: true }).s).toBeCloseTo(46 * 1.4);
    expect(step(body({ speed: 2 }, fastest), 10, { sprint: true }).s).toBe(TOP_SPEED);
  });

  it('strengthens acceleration and jumps', () => {
    expect(step(body({ accel: 2 }), 0.5).s).toBeCloseTo(2 * step(body(), 0.5).s);
    const peak = (jump: number) => {
      const b = step(body({ jump }), DT, { jump: true });
      let y = 0;
      for (let i = 0; i < 120; i++) { step(b, DT); y = Math.max(y, b.pos.y - b.H); }
      return y;
    };
    expect(peak(1.5) / peak(1)).toBeGreaterThan(2);
  });

  it('holds on to a wall at a lower speed with more grip', () => {
    const onWall = (grip: number) => {
      const b = body({ grip });
      b.up.set(1, 0, 0);
      b.fwd.set(0, 1, 0);
      b.pos.set(5, 10, 0);
      b.surf = { box: null, a: 0, s: 1 };
      b.s = 1.5;
      b.step(1e-3, { throttle: 0, turn: 0, sprint: false, jump: false, fly: false });
      return b.surf !== null;
    };
    expect(onWall(1)).toBe(false);
    expect(onWall(2)).toBe(true);
  });
});
