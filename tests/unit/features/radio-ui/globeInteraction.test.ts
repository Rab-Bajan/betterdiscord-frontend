// @vitest-environment jsdom
// Which gestures aim (and so may change the station), and when the idle globe redraws: the real createGlobe with only the WebGL renderer faked.
import { afterEach, beforeEach, expect, it, vi } from 'vitest';
import type { GlobeApi } from '../../../../src/features/radio/types';

const frames = vi.hoisted(() => ({ count: 0 }));
vi.mock('three', async (original) => ({
  ...(await original<typeof import('three')>()),
  WebGLRenderer: class {
    domElement = document.createElement('canvas');
    setPixelRatio() {} getPixelRatio() { return 1; } setSize() {} getDrawingBufferSize() {}
    render() { frames.count++; } dispose() {} forceContextLoss() {}
  }
}));
import { createGlobe } from '../../../../src/features/radio/lib/globe/createGlobe';

let globe: GlobeApi;
let canvas: HTMLCanvasElement;
const onAim = vi.fn();
const settle = () => new Promise((r) => setTimeout(r, 700));
const pointer = (type: string, id: number, x: number, y: number) =>
  // jsdom's PointerEvent is not exposed here
  canvas.dispatchEvent(Object.assign(new MouseEvent(type, { clientX: x, clientY: y, bubbles: true }), { pointerId: id, pointerType: 'touch' }));

beforeEach(() => {
  onAim.mockClear();
  vi.stubGlobal('matchMedia', () => ({ matches: true, addEventListener() {} }));
  // jsdom's frame clock has another origin than performance.now()
  vi.stubGlobal('requestAnimationFrame', (f: FrameRequestCallback) => setTimeout(() => f(performance.now()), 16));
  vi.stubGlobal('cancelAnimationFrame', clearTimeout);
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  vi.stubGlobal('fetch', () => new Promise(() => {}));
  vi.spyOn(HTMLElement.prototype, 'clientWidth', 'get').mockReturnValue(800);
  vi.spyOn(HTMLElement.prototype, 'clientHeight', 'get').mockReturnValue(600);
  HTMLCanvasElement.prototype.getContext = (() => null) as never;
  HTMLCanvasElement.prototype.setPointerCapture = () => {};
  const container = document.body.appendChild(document.createElement('div'));
  globe = createGlobe(container, { onPick() {}, onAim });
  canvas = container.querySelector('canvas')!;
  globe.setPoints([{ id: 'dabas', lat: 47.16, lon: 19.5, weight: 1 }]);
});
afterEach(() => {
  globe.dispose();
  vi.unstubAllGlobals();
  vi.restoreAllMocks();
});

it('a drag aims', async () => {
  pointer('pointerdown', 1, 400, 300);
  for (const x of [415, 417, 418]) pointer('pointermove', 1, x, 300);
  pointer('pointerup', 1, 418, 300);
  await settle();
  expect(onAim.mock.calls).toEqual([['dabas']]);
});

it('zoom buttons, the wheel and a pinch do not', async () => {
  globe.zoomBy(1.6);
  await settle();
  canvas.dispatchEvent(new WheelEvent('wheel', { deltaY: -120, cancelable: true }));
  await settle();
  pointer('pointerdown', 1, 380, 300);
  pointer('pointermove', 1, 360, 300);
  pointer('pointermove', 1, 358, 300);
  pointer('pointerdown', 2, 420, 300);
  pointer('pointermove', 2, 460, 300);
  pointer('pointerup', 2, 460, 300);
  pointer('pointermove', 1, 355, 300);
  pointer('pointerup', 1, 355, 300);
  await settle();
  expect(onAim).not.toHaveBeenCalled();
});

it('the active dot redraws only while the radio plays', async () => {
  globe.dispose();
  vi.stubGlobal('matchMedia', () => ({ matches: false, addEventListener() {} }));
  globe = createGlobe(document.body.appendChild(document.createElement('div')), { onPick() {}, onAim });
  globe.setPoints([{ id: 'dabas', lat: 47.16, lon: 19.5, weight: 1 }]);
  globe.setActive('dabas');
  const framesDuring = async () => { await settle(); frames.count = 0; await settle(); return frames.count; };
  expect(await framesDuring()).toBe(0);
  globe.setPlaying(true);
  expect(await framesDuring()).toBeGreaterThan(5);
  globe.setPlaying(false);
  expect(await framesDuring()).toBe(0);
});
