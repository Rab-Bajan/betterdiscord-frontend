// Fake browser, renderer, player and world for tests that run the whole RiderGame.
// Loaded from inside vi.mock factories, so it must not import three or the game: they would get the real modules.
import type * as THREE from 'three';
import { vi } from 'vitest';
import type { RiderGame } from '../../../../src/features/games/rider/lib/game';
import type { RiderSave } from '../../../../src/features/games/rider/lib/shop';
import type { Player } from '../../../../src/features/games/rider/types';

type GameWorld = ReturnType<typeof import('../../../../src/features/games/rider/lib/world').createWorld>;

/** What the mocked modules hand to the game; `frame` runs one 0.05 s frame of it. */
export const mocks = { frame: () => {}, player: {} as Player, world: {} as GameWorld, peds: [] as object[], camera: null as THREE.Camera | null };

export const threeMock = (real: typeof THREE) => ({
  ...real,
  Clock: class { getDelta() { return 0.05; } },
  WebGLRenderer: class {
    shadowMap = {};
    domElement = { remove() {}, requestPointerLock: () => undefined };
    setAnimationLoop(f: (() => void) | null) { if (f) mocks.frame = f; }
    setPixelRatio() {} setSize() {} render() {} dispose() {} forceContextLoss() {}
  },
});
export const worldMock = { createWorld: () => mocks.world };
export const pedsMock = { createPedestrians: () => ({ list: mocks.peds, update() {}, dispose() {} }) };
export const playerMock = { createPlayer: async (_: unknown, camera: THREE.Camera) => { mocks.camera = camera; return mocks.player; } };

export const fakePlayer = (own: Pick<Player, 'pos' | 'vel'> & Partial<Player>): Player => ({
  up: own.pos.clone().set(0, 1, 0), speed: () => 0, stamina: () => 1, grounded: () => true, launch() {}, dash() {}, setHorse() {}, setBoost() {}, wantsNitro: () => false, setNitro() {}, hold() {}, attack: () => null, update() {}, dispose() {}, ...own,
});
export const fakeWorld = (own: Pick<GameWorld, 'cars'> & Partial<GameWorld>): GameWorld =>
  ({ half: 0, buildings: [], scenery: [], setDetail: () => 900, update() {}, dispose() {}, ...own }) as GameWorld;

/** Stubs the globals the game touches; undo with vi.unstubAllGlobals(). */
export function stubBrowser(Game: typeof RiderGame) {
  const body = {};
  let saved = '', onKey = (_: object) => {};
  vi.stubGlobal('localStorage', { getItem: (k: string) => (k.includes('quality') ? 'low' : saved), setItem: (_: string, v: string) => { saved = v; } });
  vi.stubGlobal('window', { addEventListener(type: string, f: typeof onKey) { if (type === 'keydown') onKey = f; }, removeEventListener() {}, devicePixelRatio: 1 });
  vi.stubGlobal('document', { addEventListener() {}, removeEventListener() {}, createElement: () => ({ style: {}, remove() {} }), activeElement: null, pointerLockElement: null, body });
  vi.stubGlobal('HTMLElement', class {});
  vi.stubGlobal('ResizeObserver', class { observe() {} disconnect() {} });
  return {
    saved: () => JSON.parse(saved) as RiderSave,
    /** A loaded game on `save`, not riding yet. */
    async load(save: Partial<RiderSave>) {
      saved = JSON.stringify(save);
      const game = new Game({ appendChild() {}, clientWidth: 0, clientHeight: 0, parentElement: { contains: () => false } } as unknown as HTMLElement,
        { appendChild() {}, replaceChildren() {} } as unknown as HTMLElement);
      await game.start();
      return game;
    },
    press: (code: string, target: object = body) => onKey({ code, target }),
  };
}
