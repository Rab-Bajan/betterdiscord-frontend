// Téma-választás: localStorage-ben tárolt preferencia, a <html data-theme> attribútumot állítja.
// A tokenek: src/styles/themes.css; az index.html a mentett témát már az első rajzolás előtt beállítja.
import { useSyncExternalStore } from 'react';

export const THEME_KEY = 'sharkvoic_theme';

export interface ThemeInfo {
  id: string;
  label: string;
  /** Előnézeti színek a választóhoz: háttér, felület, kiemelés, másodlagos kiemelés, harmadlagos. */
  preview: readonly [string, string, string, string, string];
}

// Theme data, not UI color: these hex values only paint the picker tiles.
export const THEMES = [
  { id: 'abyss', label: 'Abyss', preview: ['#030712', '#0A1530', '#3D7BFF', '#22D3EE', '#6366F1'] },
  { id: 'sunset', label: 'Sunset', preview: ['#120712', '#241024', '#FF7A45', '#FFB547', '#E0457B'] },
  { id: 'liquid-glass', label: 'Liquid Glass', preview: ['#0B0F17', '#2E3A55', '#9ADBFF', '#E9D5FF', '#B4C6FF'] },
  { id: 'aurora', label: 'Aurora', preview: ['#04110F', '#0A221E', '#10B981', '#34F5C5', '#8B5CF6'] },
  { id: 'neon-tokyo', label: 'Neon Tokyo', preview: ['#0A0414', '#180B2E', '#FF2BD6', '#00F0FF', '#7C3AED'] },
  { id: 'ember', label: 'Ember', preview: ['#120605', '#24100C', '#FF4D2E', '#FF9F1C', '#C2185B'] },
  { id: 'forest', label: 'Forest', preview: ['#070D08', '#111D12', '#4CAF50', '#A3E635', '#2DD4BF'] },
  { id: 'royal', label: 'Royal', preview: ['#0B0614', '#1A1030', '#8B5CF6', '#F5C451', '#6D28D9'] },
  { id: 'sakura', label: 'Sakura', preview: ['#120A0F', '#24151F', '#FF6FAE', '#FFB3D1', '#C084FC'] },
  { id: 'deep-space', label: 'Deep Space', preview: ['#02030A', '#0A0D26', '#6366F1', '#7DD3FC', '#EC4899'] }
] as const satisfies readonly ThemeInfo[];

export type ThemeId = (typeof THEMES)[number]['id'];
export const DEFAULT_THEME: ThemeId = 'abyss';

/** Ismeretlen vagy hibás érték: alapértelmezett téma. */
export function parseThemeId(value: unknown): ThemeId {
  return THEMES.some((t) => t.id === value) ? (value as ThemeId) : DEFAULT_THEME;
}

export function applyTheme(id: ThemeId, root: { dataset: Record<string, string | undefined> } | undefined =
  typeof document === 'undefined' ? undefined : document.documentElement): void {
  if (root) root.dataset.theme = id;
}

function load(): ThemeId {
  try { return parseThemeId(localStorage.getItem(THEME_KEY)); } catch { return DEFAULT_THEME; }
}

let current: ThemeId = typeof window === 'undefined' ? DEFAULT_THEME : load();
const listeners = new Set<() => void>();

export const getTheme = (): ThemeId => current;

export function setTheme(id: ThemeId): void {
  current = parseThemeId(id);
  applyTheme(current);
  try { localStorage.setItem(THEME_KEY, current); } catch { /* nincs tárhely */ }
  listeners.forEach((l) => l());
}

const subscribe = (l: () => void) => {
  listeners.add(l);
  return () => listeners.delete(l);
};

export function useTheme(): ThemeId {
  return useSyncExternalStore(subscribe, getTheme, getTheme);
}
