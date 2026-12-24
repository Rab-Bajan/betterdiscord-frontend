import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { RiderGame } from '../../../../src/features/games/rider/lib/game';
import { fakePlayer, fakeWorld, mocks, stubBrowser } from './riderFakes';

vi.mock('three', async (importOriginal) => (await import('./riderFakes')).threeMock(await importOriginal()));
vi.mock('../../../../src/features/games/rider/lib/world', async () => (await import('./riderFakes')).worldMock);
vi.mock('../../../../src/features/games/rider/lib/peds', async () => (await import('./riderFakes')).pedsMock);
vi.mock('../../../../src/features/games/rider/lib/player', async () => (await import('./riderFakes')).playerMock);

afterEach(() => vi.unstubAllGlobals());

describe('rider minimap', () => {
  it('follows the rider, keeps the heading while looking straight up, and lists the flying planes', async () => {
    const browser = stubBrowser(RiderGame), pos = new THREE.Vector3(12, 1, -40);
    mocks.player = fakePlayer({ pos, vel: new THREE.Vector3() });
    mocks.world = fakeWorld({ half: 900, cars: { list: [], touching: () => [], knock() {}, update() {} } });
    const game = await browser.load({});
    const camera = mocks.camera as THREE.PerspectiveCamera, view = () => game.mapView()!;
    camera.lookAt(1, 0, 0); // east
    expect(view().pos).toBe(pos);
    expect(view().heading.x).toBeCloseTo(1);
    camera.lookAt(0, 1, 0);
    expect(view().heading.x).toBeCloseTo(1);
    expect(view().planes).toHaveLength(12);

    browser.press('KeyM');
    expect(game.getSnapshot().map).toBe('small'); // only while riding
    game.play();
    const steps = [1, 2, 3].map(() => { browser.press('KeyM'); return game.getSnapshot().map; });
    expect(steps).toEqual(['large', 'off', 'small']);
    browser.press('KeyM', {}); // typed into a chat field
    expect(game.getSnapshot().map).toBe('small');
    game.destroy();
  });
});
