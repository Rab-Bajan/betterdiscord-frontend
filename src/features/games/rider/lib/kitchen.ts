// Horse food: ingredients, recipes, cooking and the meal that wears off while riding.
import type { Boost } from './boost';
import { spend } from './shop';
import type { RiderSave } from './shop';

export type IngredientId = 'zab' | 'repa' | 'alma' | 'mez';

export const INGREDIENTS: readonly { id: IngredientId; name: string; price: number }[] = [
  { id: 'zab', name: 'Zab', price: 200 },
  { id: 'repa', name: 'Répa', price: 300 },
  { id: 'alma', name: 'Alma', price: 500 },
  { id: 'mez', name: 'Méz', price: 1500 },
];
export const ingredientName = (id: IngredientId): string => INGREDIENTS.find((i) => i.id === id)!.name;

export interface Recipe {
  name: string;
  /** In the order they go into the trough. */
  steps: readonly IngredientId[];
  /** Speed multiplier and seconds of riding when stirred perfectly. */
  speed: number; seconds: number;
  /** Meals to cook before it unlocks. */
  after: number;
}

export const RECIPES: readonly Recipe[] = [
  { name: 'Répás zab', steps: ['zab', 'repa'], speed: 1.05, seconds: 180, after: 0 },
  { name: 'Almás abrak', steps: ['zab', 'alma', 'repa'], speed: 1.08, seconds: 240, after: 2 },
  { name: 'Mézes csemege', steps: ['repa', 'mez', 'alma'], speed: 1.12, seconds: 360, after: 5 },
  { name: 'Bajnokok étke', steps: ['zab', 'repa', 'alma', 'mez'], speed: 1.15, seconds: 480, after: 10 },
];
const WORST = RECIPES[0]!, BEST = RECIPES[RECIPES.length - 1]!; // the limits of every meal

/** The horse's current food: speed multiplier, seconds of riding left and at the start. */
export interface Meal { speed: number; left: number; total: number }
export interface Kitchen { stock: Record<IngredientId, number>; /** Meals cooked so far. */ cooked: number; meal: Meal | null }

/** The next ingredient the recipe wants, undefined when the trough has them all. */
export const nextStep = (recipe: Recipe, inTrough: number): IngredientId | undefined => recipe.steps[inTrough];

export const isUnlocked = ({ cooked }: Kitchen, recipe: Recipe): boolean => cooked >= recipe.after;

/** Half width of the green zone in the middle of the stirring bar, whose length is 1. */
export const GREEN = 0.08;

/** 1 in the green zone, falling to 0 at both ends of the bar. */
export const accuracyAt = (pos: number): number =>
  Math.min(1, Math.max(0, (0.5 - Math.abs(pos - 0.5)) / (0.5 - GREEN)));

/** Buys one. False, with `save` unchanged, when it is unaffordable. */
export function buyIngredient(save: RiderSave, id: IngredientId): boolean {
  if (!spend(save, INGREDIENTS.find((i) => i.id === id)!.price)) return false;
  save.kitchen.stock[id]++;
  return true;
}

/** Uses up the ingredients and replaces the current meal. False, with `save` unchanged, when locked or something is missing. */
export function cook({ kitchen }: RiderSave, recipe: Recipe, accuracy: number): boolean {
  // no recipe takes the same ingredient twice
  if (!isUnlocked(kitchen, recipe) || recipe.steps.some((id) => kitchen.stock[id] < 1)) return false;
  for (const id of recipe.steps) kitchen.stock[id]--;
  kitchen.cooked++;
  const total = Math.round(WORST.seconds + (recipe.seconds - WORST.seconds) * accuracy);
  const speed = Math.round((WORST.speed + (recipe.speed - WORST.speed) * accuracy) * 100) / 100; // whole percents, as shown
  kitchen.meal = { speed, left: total, total };
  return true;
}

export const mealBoost = ({ meal }: Kitchen): Partial<Boost> => (meal ? { speed: meal.speed } : {});

/** Lets `dt` seconds of riding pass. True when the meal has just worn off. */
export function eat(kitchen: Kitchen, dt: number): boolean {
  if (!kitchen.meal) return false;
  kitchen.meal.left -= dt;
  if (kitchen.meal.left > 0) return false;
  kitchen.meal = null;
  return true;
}

export const mealPercent = ({ speed }: Pick<Meal, 'speed'>): string => `+${Math.round((speed - 1) * 100)}%`;

export function fmtTime(seconds: number): string {
  const s = Math.ceil(seconds);
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, '0')}`;
}

/** localStorage is user-editable: keeps only well-formed values within the limits of the recipes, never throws. */
export function parseKitchen(raw: unknown): Kitchen {
  const record = (from: unknown): Record<string, unknown> => (typeof from === 'object' && from !== null ? from as Record<string, unknown> : {});
  const count = (n: unknown): number => (Number.isSafeInteger(n) && (n as number) > 0 ? n as number : 0);
  const stored = record(record(raw).kitchen), stock = record(stored.stock), { speed, left, total } = record(stored.meal);
  const within = (n: unknown, min: number, max: number): n is number => typeof n === 'number' && n >= min && n <= max;
  return {
    stock: { zab: count(stock.zab), repa: count(stock.repa), alma: count(stock.alma), mez: count(stock.mez) },
    cooked: count(stored.cooked),
    meal: within(speed, WORST.speed, BEST.speed) && within(total, WORST.seconds, BEST.seconds) && within(left, 0, total) && left > 0 ? { speed, left, total } : null,
  };
}
