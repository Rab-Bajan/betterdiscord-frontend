import { afterEach, describe, expect, it, vi } from 'vitest';
import * as THREE from 'three';
import { createBody, type Body } from '../../../../src/features/games/rider/lib/body';
import { createInput } from '../../../../src/features/games/rider/lib/player';
import { HORSES } from '../../../../src/features/games/rider/lib/shop';

const DT = 1 / 60;
const box = (x: number, z: number, w: number, d: number, h: number, y = 0) => ({
  box: new THREE.Box3(new THREE.Vector3(x, y, z), new THREE.Vector3(x + w, y + h, z + d)),
});
const ride = (buildings: ReturnType<typeof box>[], half = 200) => {
  const b = createBody({ buildings, half });
  b.pos.set(0, 1, 0);
  return b;
};
/** Steps until `until` holds (true) or `secs` run out (false). */
const run = (b: Body, secs: number, inp: { throttle?: number; turn?: number; sprint?: boolean; jump?: boolean } = {}, until?: () => boolean) => {
  for (let t = 0; t < secs; t += DT) {
    b.step(DT, { throttle: inp.throttle ?? 1, turn: (inp.turn ?? 0) * DT, sprint: inp.sprint ?? false, jump: inp.jump ?? false });
    if (until?.()) return true;
  }
  return false;
};
const up = (b: Body) => b.up.toArray().map(Math.round).join();

describe('rider body', () => {
  it('gallops ground -> wall -> roof -> far wall -> ground', () => {
    const b = ride([box(-20, 20, 40, 15, 20)]);
    const seen = [up(b)];
    run(b, 12, {}, () => {
      if (up(b) !== seen.at(-1)) seen.push(up(b));
      return seen.length === 5;
    });
    expect(seen).toEqual(['0,1,0', '0,0,-1', '0,1,0', '0,0,1', '0,1,0']);
    run(b, 1);
    expect(b.pos.y).toBeCloseTo(1);
    expect(b.pos.z).toBeGreaterThan(36);
    expect(b.fwd.z).toBeCloseTo(1);
  });

  it('climbs from a standstill against the wall instead of staying stuck', () => {
    const b = ride([box(-20, 2.2, 40, 15, 20)]);
    expect(run(b, 1, {}, () => up(b) === '0,0,-1' && b.pos.y > 3)).toBe(true);
  });

  it('keeps moving while steering along a wall, and climbs once steered into it', () => {
    const b = ride([box(3, -100, 10, 200, 20)]);
    run(b, 2);
    b.pos.x = 1.4;
    const z = b.pos.z;
    run(b, 0.15, { turn: 1 });
    expect(b.pos.z - z).toBeGreaterThan(1.5);
    expect(run(b, 1, { turn: 1 }, () => up(b) === '-1,0,0')).toBe(true);
  });

  it('carries a leap into a wall on up the wall', () => {
    const b = ride([box(-20, 20, 40, 15, 20)]);
    run(b, 3, {}, () => b.pos.z > 14);
    run(b, DT, { jump: true });
    expect(run(b, 1, {}, () => up(b) === '0,0,-1')).toBe(true);
    expect(b.s).toBeGreaterThan(8);
  });

  it('keeps its heading when it loses grip and falls off a wall', () => {
    const b = ride([box(-20, 20, 40, 15, 20)]);
    run(b, 5, {}, () => b.pos.y > 8);
    expect(run(b, 5, { throttle: -1 }, () => b.surf?.box === null)).toBe(true);
    expect(b.pos.y).toBeCloseTo(1);
    expect(b.fwd.z).toBeGreaterThan(0.99); // still facing the wall it was climbing
  });

  it('steps across slightly uneven neighbouring roofs without falling in between', () => {
    const b = ride([box(-20, 20, 40, 15, 20), box(-20, 35, 40, 15, 20.5), box(-20, 51, 40, 15, 20)]);
    run(b, 6, {}, () => b.pos.y > 20.9);
    expect(run(b, 6, {}, () => { expect(up(b)).toBe('0,1,0'); return b.pos.z > 60; })).toBe(true);
  });

  it('veers off along the border instead of galloping on the spot, corners included', () => {
    for (const [x, z] of [[0, 1], [0, -1], [1, 0], [-1, 0], [1, 1], [-1, -1]] as const) {
      const b = ride([], 30);
      b.fwd.set(x, 0, z).normalize();
      run(b, 5);
      const from = b.pos.clone();
      run(b, 0.5);
      expect(b.pos.distanceTo(from)).toBeGreaterThan(3);
      expect(Math.max(Math.abs(b.pos.x), Math.abs(b.pos.z))).toBeLessThanOrEqual(30);
    }
  });

  it('does not sink into the ground when drifting down a wall towards another wall', () => {
    const b = ride([box(-20, 20, 40, 15, 20), box(12, 5, 10, 15, 20)]);
    run(b, 5, {}, () => b.pos.y > 3);
    b.pos.set(-8, 1.7, 19);
    b.fwd.set(0.985, -0.17, 0).normalize();
    run(b, 1.5, {}, () => { expect(b.pos.y).toBeGreaterThan(0.9); return up(b) !== '0,0,-1'; });
  });

  it('re-seats a standing horse when its size changes', () => {
    const b = ride([]);
    b.resize(1.2);
    expect(b.pos.y).toBeCloseTo(1.2);
  });

  it('never gets inside a building, underground or off the map on random rides', () => {
    let seed = 11;
    const rnd = () => (seed = (seed * 16807) % 2147483647) / 2147483647;
    for (let n = 0; n < 40; n++) {
      const city = [box(-8, -8, 16, 14, 6), box(-2, -2, 4, 4, 20, 6)]; // hill with a tower on top
      for (let i = 0; i < 8; i++) {
        const x = -45 + (i % 4) * 24, z = i < 4 ? -26 : 12, w = 10 + rnd() * 8, h = 11 + rnd() * 20;
        city.push(box(x, z, w, 14, h), box(x + w + (rnd() < 0.5 ? 0 : rnd() * 4), z + rnd() * 3, 5, 14, rnd() < 0.5 ? h + rnd() * 2 - 1 : 8 + rnd() * 20));
      }
      const b = ride(city, 60);
      b.stats = HORSES.at(-1)!; // the fastest horse
      b.resize(HORSES.at(-1)!.scale);
      b.pos.set(0, b.H, 40);
      let turn = 0;
      for (let i = 0; i < 1500; i++) {
        if (i % 40 === 0) turn = rnd() < 0.5 ? 0 : (rnd() - 0.5) * 4;
        b.step(rnd() < 0.1 ? 0.05 : DT, { throttle: 1, turn: turn * DT, sprint: rnd() < 0.4, jump: rnd() < 0.01 });
        const gap = Math.min(...city.map((c) => c.box.distanceToPoint(b.pos)));
        const ok = gap > 0.3 && b.pos.y > 0.7 && Math.max(Math.abs(b.pos.x), Math.abs(b.pos.z)) <= 60
          && Math.abs(b.fwd.length() - 1) < 1e-3 && Math.abs(b.fwd.dot(b.up)) < 1e-3;
        if (!ok) expect.fail(`ride ${n}, step ${i}: gap ${gap}, pos ${b.pos.toArray().join()}`);
      }
    }
  });
});

describe('rider input', () => {
  afterEach(() => vi.unstubAllGlobals());

  class FakeElement extends EventTarget {
    constructor(private readonly typing: boolean) { super(); }
    closest() { return this.typing ? this : null; }
  }
  const setup = () => {
    const win = new EventTarget(), doc = Object.assign(new EventTarget(), { pointerLockElement: null as unknown, hidden: false });
    vi.stubGlobal('window', win);
    vi.stubGlobal('document', doc);
    vi.stubGlobal('Element', FakeElement);
    const dom = Object.assign(new FakeElement(false), { requestPointerLock: vi.fn() });
    const stop = new AbortController();
    const input = createInput(dom as unknown as HTMLElement, stop.signal);
    const fire = (to: EventTarget, type: string, props: object = {}, target?: FakeElement) => {
      const e = Object.assign(new Event(type, { cancelable: true }), props);
      if (target) Object.defineProperty(e, 'target', { value: target });
      to.dispatchEvent(e);
      return e;
    };
    return { win, doc, dom, stop, input, fire };
  };

  it('leaves typing in chat inputs and browser shortcuts alone', () => {
    const { win, input, fire } = setup();
    expect(fire(win, 'keydown', { code: 'KeyW' }, new FakeElement(true)).defaultPrevented).toBe(false);
    fire(win, 'keydown', { code: 'KeyS', ctrlKey: true });
    expect(input.down('KeyW', 'KeyS')).toBe(false);
    fire(win, 'keydown', { code: 'KeyW' });
    expect(input.down('KeyW')).toBe(true);
  });

  it('releases held keys on blur, lost pointer lock and focus moving to an input', () => {
    const { win, doc, input, fire } = setup();
    const lose = [() => fire(win, 'blur'), () => fire(doc, 'pointerlockchange'), () => fire(doc, 'focusin', {}, new FakeElement(true))];
    for (const f of lose) {
      fire(win, 'keydown', { code: 'KeyW' });
      f();
      expect(input.down('KeyW')).toBe(false);
    }
  });

  it('attacks on left clicks, except the one that grabs the pointer', () => {
    const { win, doc, dom, input, fire } = setup();
    fire(dom, 'mousedown', { button: 0 });
    fire(dom, 'click');
    expect(dom.requestPointerLock).toHaveBeenCalledOnce();
    expect(input.state).toMatchObject({ attack: false, attackAt: -Infinity });
    doc.pointerLockElement = dom;
    fire(doc, 'pointerlockchange');
    fire(win, 'mouseup', { button: 0 });
    fire(dom, 'mousedown', { button: 2 });
    expect(input.state.attack).toBe(false);
    fire(dom, 'mousedown', { button: 0 });
    expect(input.state.attack).toBe(true);
    fire(win, 'mouseup', { button: 0 });
    expect(input.state.attack).toBe(false);
    expect(input.state.attackAt).toBeGreaterThan(0); // a click shorter than a frame still counts
    doc.pointerLockElement = null;
    fire(doc, 'pointerlockchange');
    expect(input.state.attackAt).toBe(-Infinity);
  });

  it('stops listening once aborted', () => {
    const { win, doc, dom, stop, input, fire } = setup();
    doc.pointerLockElement = dom;
    stop.abort();
    fire(win, 'keydown', { code: 'KeyW' });
    fire(doc, 'mousemove', { movementX: 50, movementY: 50 });
    doc.pointerLockElement = null;
    fire(dom, 'click');
    expect(input.down('KeyW')).toBe(false);
    expect(input.state.yaw).toBe(0);
    expect(dom.requestPointerLock).not.toHaveBeenCalled();
  });
});
