import { Color } from 'three';

/** Theme token "61 123 255" to 0..1 channels; null when it is missing or malformed. */
export function parseChannels(value: string): [number, number, number] | null {
  const parts = value.trim().split(/[\s,]+/).map(Number);
  if (parts.length !== 3 || parts.some((n) => !Number.isFinite(n))) return null;
  return [parts[0]! / 255, parts[1]! / 255, parts[2]! / 255];
}

export const THEME_UNIFORMS = {
  uVoid: '--bg-void',
  uBlue: '--accent-blue',
  uCyan: '--accent-cyan',
  uIndigo: '--accent-indigo',
  uText: '--text-primary'
} as const;

/** Copies the current theme into the shader colours. The shaders write display values, so there is no colour-space conversion. */
export function applyTheme(uniforms: Record<keyof typeof THEME_UNIFORMS, { value: Color }>): void {
  const style = getComputedStyle(document.documentElement);
  for (const [name, token] of Object.entries(THEME_UNIFORMS)) {
    const channels = parseChannels(style.getPropertyValue(token));
    if (channels) uniforms[name as keyof typeof THEME_UNIFORMS].value.fromArray(channels);
  }
}
