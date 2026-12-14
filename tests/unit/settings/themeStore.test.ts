import { describe, expect, it } from 'vitest';
import css from '../../../src/styles/themes.css?raw';
import { THEMES, parseThemeId, applyTheme } from '../../../src/features/settings/lib/themeStore';

describe('themeStore', () => {
  it('falls back to abyss for unknown or bad values', () => {
    expect(parseThemeId('sunset')).toBe('sunset');
    expect(parseThemeId('nope')).toBe('abyss');
    expect(parseThemeId(null)).toBe('abyss');
    expect(parseThemeId(42)).toBe('abyss');
  });

  it('sets data-theme on the root', () => {
    const root = { dataset: {} as Record<string, string | undefined> };
    applyTheme('liquid-glass', root);
    expect(root.dataset.theme).toBe('liquid-glass');
  });

  it('every theme id has a token block in themes.css', () => {
    expect(THEMES).toHaveLength(10);
    for (const t of THEMES) expect(css).toContain(`[data-theme="${t.id}"]`);
  });
});
