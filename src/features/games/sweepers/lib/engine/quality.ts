// Grafikai minőség (Sweepers): a preset egy játékindításra rögzül, így menet közben nincs shader-újrafordítás.
// Az Alacsony a mai kinézet; minden realizmus-funkció egy preset-kapcsolón lóg, így az Alacsony visszaállítás is.

export const SWEEPERS_QUALITY_KEY = 'sweepers.quality.v1';
export const SWEEPERS_QUALITIES = ['low', 'medium', 'high', 'ultra'] as const;
export type SweepersQuality = (typeof SWEEPERS_QUALITIES)[number];

export interface QualityPreset {
  readonly label: string;
  /** Cap of the renderer pixel ratio. */
  readonly pixelRatio: number;
  /** Shadow map sizes: sun, nearest-lamp spot, depot flood. */
  readonly sunShadow: number;
  readonly lampShadow: number;
  readonly floodShadow: number;
  /** Gradient sky dome + PMREM environment map of size `envSize`. */
  readonly envMap: boolean;
  readonly envSize: number;
  /** Per-vertex roughness / metalness / wear and the procedural bump. */
  readonly pbr: boolean;
}

export const QUALITY_PRESETS: Readonly<Record<SweepersQuality, QualityPreset>> = {
  low: { label: 'Alacsony', pixelRatio: 1, sunShadow: 2048, lampShadow: 512, floodShadow: 1024, envMap: false, envSize: 0, pbr: false },
  medium: { label: 'Közepes', pixelRatio: 1.5, sunShadow: 2048, lampShadow: 512, floodShadow: 1024, envMap: true, envSize: 128, pbr: true },
  high: { label: 'Magas', pixelRatio: 2, sunShadow: 2048, lampShadow: 1024, floodShadow: 1024, envMap: true, envSize: 256, pbr: true },
  ultra: { label: 'Ultra', pixelRatio: 2, sunShadow: 4096, lampShadow: 1024, floodShadow: 2048, envMap: true, envSize: 256, pbr: true }
};

export const DEFAULT_SWEEPERS_QUALITY: SweepersQuality = 'medium';

export const isSweepersQuality = (value: unknown): value is SweepersQuality =>
  typeof value === 'string' && (SWEEPERS_QUALITIES as readonly string[]).includes(value);

/** The stored quality; anything missing, invalid or unreadable (node, privacy mode) is medium. */
export function loadSweepersQuality(): SweepersQuality {
  try {
    const value = globalThis.localStorage?.getItem(SWEEPERS_QUALITY_KEY);
    return isSweepersQuality(value) ? value : DEFAULT_SWEEPERS_QUALITY;
  } catch {
    return DEFAULT_SWEEPERS_QUALITY;
  }
}

export function saveSweepersQuality(q: SweepersQuality): void {
  try {
    globalThis.localStorage?.setItem(SWEEPERS_QUALITY_KEY, q);
  } catch { /* csak kényelmi beállítás */ }
}

let session: SweepersQuality = DEFAULT_SWEEPERS_QUALITY;

/** Fixes the quality for the game about to start (before anything is built); applies at the next start. */
export function beginQualitySession(q: SweepersQuality = loadSweepersQuality()): SweepersQuality {
  session = isSweepersQuality(q) ? q : DEFAULT_SWEEPERS_QUALITY;
  return session;
}

export const sessionQuality = (): QualityPreset => QUALITY_PRESETS[session];
