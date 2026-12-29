import * as THREE from 'three';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { createCars } from '../../../../src/features/games/rider/lib/cars';
import { RiderGame } from '../../../../src/features/games/rider/lib/game';
import { GREEN, RECIPES, accuracyAt, buyIngredient, cook, eat, fmtTime, isUnlocked, mealBoost, nextStep, parseKitchen } from '../../../../src/features/games/rider/lib/kitchen';
import type { Kitchen } from '../../../../src/features/games/rider/lib/kitchen';
import { emptySave } from '../../../../src/features/games/rider/lib/shop';
import { fakePlayer, fakeWorld, mocks, stubBrowser } from './riderFakes';

vi.mock('three', async (importOriginal) => (await import('./riderFakes')).threeMock(await importOriginal()));
vi.mock('../../../../src/features/games/rider/lib/world', async () => (await import('./riderFakes')).worldMock);
vi.mock('../../../../src/features/games/rider/lib/peds', async () => (await import('./riderFakes')).pedsMock);
vi.mock('../../../../src/features/games/rider/lib/player', async () => (await import('./riderFakes')).playerMock);

afterEach(() => { vi.unstubAllGlobals(); });

const [first, second, third, best] = RECIPES as [typeof RECIPES[0], typeof RECIPES[0], typeof RECIPES[0], typeof RECIPES[0]];
const full = (own: Partial<Kitchen> = {}): Kitchen => ({ stock: { zab: 9, repa: 9, alma: 9, mez: 9 }, cooked: 10, meal: null, ...own });

describe('rider kitchen', () => {
  it('asks for the ingredients in recipe order', () => {
    expect([0, 1, 2, 3].map((n) => nextStep(second, n))).toEqual(['zab', 'alma', 'repa', undefined]);
    for (const { steps } of RECIPES) expect(new Set(steps).size).toBe(steps.length);
  });

  it('sells ingredients one by one and refuses without touching the save', () => {
    const save = { ...emptySave(), money: 1999 };
    expect(buyIngredient(save, 'mez')).toBe(true);
    expect(buyIngredient(save, 'alma')).toBe(false); // 1 Ft short
    expect(save).toMatchObject({ money: 499, kitchen: { stock: { zab: 0, repa: 0, alma: 0, mez: 1 } } });
  });

  it('rates stirring by the distance from the green zone', () => {
    expect([0.5, 0.5 - GREEN + 0.001, 0.5 + GREEN - 0.001].map(accuracyAt)).toEqual([1, 1, 1]);
    expect([0, 1, -0.1, 1.1].map(accuracyAt)).toEqual([0, 0, 0, 0]);
    expect(accuracyAt(0.21)).toBeCloseTo(0.5);
    expect(accuracyAt(0.79)).toBeCloseTo(0.5);
  });

  it('makes a stronger and longer meal the better it was stirred, never below +5% and 3 minutes', () => {
    const meal = (recipe: typeof first, accuracy: number) => {
      const save = { ...emptySave(), kitchen: full() };
      expect(cook(save, recipe, accuracy)).toBe(true);
      return save.kitchen.meal;
    };
    expect(RECIPES.map((r) => meal(r, 1))).toEqual([[1.05, 180], [1.08, 240], [1.12, 360], [1.15, 480]].map(([speed, total]) => ({ speed, left: total, total })));
    for (const r of RECIPES) expect(meal(r, 0)).toEqual({ speed: 1.05, left: 180, total: 180 });
    expect(meal(best, 0.5)).toEqual({ speed: 1.1, left: 330, total: 330 });
  });

  it('unlocks recipes by meals cooked', () => {
    const open = (cooked: number) => RECIPES.map((r) => isUnlocked(full({ cooked }), r));
    expect(open(0)).toEqual([true, false, false, false]);
    expect(open(2)).toEqual([true, true, false, false]);
    expect(open(4)).toEqual([true, true, false, false]);
    expect(open(5)).toEqual([true, true, true, false]);
    expect(open(10)).toEqual([true, true, true, true]);
  });

  it('uses up one of each ingredient, and nothing when locked or something is missing', () => {
    const save = { ...emptySave(), kitchen: full({ cooked: 1, stock: { zab: 2, repa: 1, alma: 9, mez: 9 } }) };
    const before = structuredClone(save);
    expect(cook(save, second, 1)).toBe(false);
    expect(save).toEqual(before);
    expect(cook(save, first, 1)).toBe(true);
    expect(save.kitchen).toMatchObject({ stock: { zab: 1, repa: 0, alma: 9, mez: 9 }, cooked: 2 });
    const eaten = structuredClone(save);
    expect(cook(save, second, 1)).toBe(false); // no carrot
    expect(save).toEqual(eaten);
  });

  it('wears off once', () => {
    const kitchen = full({ meal: { speed: 1.12, left: 1, total: 360 } });
    expect(mealBoost(kitchen)).toEqual({ speed: 1.12 });
    expect([eat(kitchen, 0.6), eat(kitchen, 0.6), eat(kitchen, 0.6)]).toEqual([false, true, false]);
    expect(mealBoost(kitchen)).toEqual({});
  });

  it('shows the time left', () => {
    expect([480, 65, 59.2, 0.1].map(fmtTime)).toEqual(['8:00', '1:05', '1:00', '0:01']);
  });

  it('keeps only well-formed data from a stored save', () => {
    const empty = emptySave().kitchen;
    for (const kitchen of [undefined, null, 5, 'x', [], { stock: 3, cooked: -1, meal: 7 }, { stock: { zab: -2, repa: 1.5, alma: '3', ufo: 4 }, cooked: 'sok' }]) {
      expect(parseKitchen({ kitchen })).toEqual(empty);
    }
    expect(parseKitchen(null)).toEqual(empty);
    const good = { speed: 1.08, left: 12.5, total: 240 };
    expect(parseKitchen({ kitchen: { meal: good } }).meal).toEqual(good);
    for (const bad of [{ speed: 9 }, { speed: 1 }, { speed: null }, { left: 0 }, { left: -3 }, { left: 241 }, { left: '9' }, { total: 1e9 }, { total: 10, left: 5 }, { total: undefined }]) {
      expect(parseKitchen({ kitchen: { meal: { ...good, ...bad } } }).meal).toBeNull();
    }
  });

  const world = () => {
    mocks.world = fakeWorld({ cars: createCars(new THREE.Group(), [], new THREE.MeshBasicMaterial(), [], 305) });
    const setBoost = vi.fn();
    mocks.player = fakePlayer({ pos: new THREE.Vector3(), vel: new THREE.Vector3(), setBoost });
    return setBoost;
  };
  const ride = (seconds: number) => { for (let i = 0; i < seconds * 20; i++) mocks.frame(); };

  it('feeds the horse, counts the time only while riding and saves it on the way', async () => {
    const browser = stubBrowser(RiderGame), setBoost = world();
    const game = await browser.load({ money: 500, kitchen: full({ stock: { zab: 0, repa: 0, alma: 0, mez: 0 }, cooked: 0 }) });
    const speed = () => (setBoost.mock.lastCall![0] as { speed: number }).speed;
    expect(game.cook(first, 1)).toBeNull();
    game.buyIngredient('zab');
    game.buyIngredient('repa');
    expect(game.cook(first, 1)).toEqual({ speed: 1.05, left: 180, total: 180 });
    expect(speed()).toBe(1.05);
    expect(browser.saved()).toMatchObject({ money: 0, kitchen: { cooked: 1, meal: { left: 180 } } });

    ride(5); // not riding yet
    expect(game.getSnapshot().kitchen.meal!.left).toBe(180);
    game.play();
    ride(5);
    expect(game.getSnapshot().kitchen.meal!.left).toBeCloseTo(175, 0);
    expect(browser.saved().kitchen.meal!.left).toBeGreaterThan(179);
    ride(6);
    expect(browser.saved().kitchen.meal!.left).toBeCloseTo(170, 0); // every 10 s
    game.openShop();
    expect(browser.saved().kitchen.meal!.left).toBeCloseTo(169, 0); // on every pause
    ride(20);
    game.closeShop();
    ride(3);
    game.destroy();
    expect(browser.saved().kitchen.meal!.left).toBeCloseTo(166, 0);
  });

  it('goes on after a reload and takes the bonus back at the end', async () => {
    const browser = stubBrowser(RiderGame), setBoost = world();
    const game = await browser.load({ kitchen: full({ meal: { speed: 1.15, left: 2, total: 480 } }) });
    expect(setBoost).toHaveBeenLastCalledWith(expect.objectContaining({ speed: 1.15 }));
    game.play();
    ride(2.5);
    expect(setBoost).toHaveBeenLastCalledWith(expect.objectContaining({ speed: 1 }));
    expect(game.getSnapshot().kitchen.meal).toBeNull();
    expect(game.getSnapshot().hint).toContain('Elfogyott');
    expect(browser.saved().kitchen.meal).toBeNull();
    game.destroy();
  });
});
