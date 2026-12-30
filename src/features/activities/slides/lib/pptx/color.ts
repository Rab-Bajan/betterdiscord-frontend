/** DrawingML colours and fills to CSS. */
import { attr, kid, kids, num, relAttr } from './xml';

/** sRGB and alpha, 0–1. */
type Rgba = [number, number, number, number];

export interface Colors {
  /** Theme slots (`dk1`, `accent1`, …) as hex without `#`. */
  scheme: Record<string, string>;
  /** `bg1` → `lt1` … */
  map: Record<string, string>;
  /** What `phClr` means inside a theme format. */
  ph?: Rgba;
}

const PRESET: Record<string, string> = {
  black: '000000', white: 'ffffff', red: 'ff0000', green: '008000', blue: '0000ff', yellow: 'ffff00', cyan: '00ffff', aqua: '00ffff',
  magenta: 'ff00ff', fuchsia: 'ff00ff', gray: '808080', grey: '808080', ltGray: 'd3d3d3', lightGray: 'd3d3d3', dkGray: 'a9a9a9',
  darkGray: 'a9a9a9', silver: 'c0c0c0', orange: 'ffa500', purple: '800080', brown: 'a52a2a', pink: 'ffc0cb', navy: '000080',
  dkBlue: '00008b', darkBlue: '00008b', ltBlue: 'add8e6', lightBlue: 'add8e6', dkGreen: '006400', darkGreen: '006400', lime: '00ff00',
  dkRed: '8b0000', darkRed: '8b0000', gold: 'ffd700', teal: '008080', maroon: '800000', olive: '808000'
};
const COLOR_TAGS = ['srgbClr', 'schemeClr', 'sysClr', 'prstClr', 'scrgbClr', 'hslClr'];

const clamp = (v: number) => Math.max(0, Math.min(1, v));
const toLinear = (v: number) => (v <= 0.04045 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4);
const toSrgb = (v: number) => (v <= 0.0031308 ? v * 12.92 : 1.055 * v ** (1 / 2.4) - 0.055);
const fromHex = (hex: string): Rgba => {
  const v = /^[0-9a-f]{6}$/i.test(hex) ? Number.parseInt(hex, 16) : 0;
  return [(v >> 16) / 255, ((v >> 8) & 255) / 255, (v & 255) / 255, 1];
};

function toHsl(r: number, g: number, b: number): [number, number, number] {
  const max = Math.max(r, g, b), min = Math.min(r, g, b), d = max - min, l = (max + min) / 2;
  if (!d) return [0, 0, l];
  const h = max === r ? ((g - b) / d + 6) % 6 : max === g ? (b - r) / d + 2 : (r - g) / d + 4;
  return [h / 6, d / (1 - Math.abs(2 * l - 1)), l];
}

function fromHsl(h: number, s: number, l: number): [number, number, number] {
  const a = s * Math.min(l, 1 - l);
  const f = (n: number) => {
    const k = (n + h * 12) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  };
  return [f(0), f(8), f(4)];
}

/** The colour element inside `parent` (a solidFill, a gs, a fontRef, …). */
export function readColor(parent: Element | undefined, colors: Colors): Rgba | undefined {
  const el = kids(parent, ...COLOR_TAGS)[0];
  if (!el) return undefined;
  const val = attr(el, 'val') ?? '';
  let c: Rgba;
  if (el.localName === 'schemeClr') {
    if (val === 'phClr') {
      if (!colors.ph) return undefined;
      c = [...colors.ph];
    } else {
      const slot = colors.map[val] ?? val;
      c = fromHex(colors.scheme[slot] ?? '000000');
    }
  } else if (el.localName === 'sysClr') c = fromHex(attr(el, 'lastClr') ?? (val === 'window' ? 'ffffff' : '000000'));
  else if (el.localName === 'prstClr') c = fromHex(PRESET[val] ?? '000000');
  else if (el.localName === 'scrgbClr') {
    const part = (name: string) => toSrgb(clamp((num(el, name) ?? 0) / 100000));
    c = [part('r'), part('g'), part('b'), 1];
  } else if (el.localName === 'hslClr') {
    c = [...fromHsl((num(el, 'hue') ?? 0) / 21600000, (num(el, 'sat') ?? 0) / 100000, (num(el, 'lum') ?? 0) / 100000), 1];
  } else c = fromHex(val);

  for (const mod of kids(el)) {
    const v = (num(mod, 'val') ?? 0) / 100000;
    const hsl = (change: (h: number, s: number, l: number) => [number, number, number]) => {
      const [h, s, l] = change(...toHsl(c[0], c[1], c[2]));
      c = [...fromHsl(((h % 1) + 1) % 1, clamp(s), clamp(l)), c[3]];
    };
    const each = (change: (x: number) => number) => {
      c = [clamp(change(c[0])), clamp(change(c[1])), clamp(change(c[2])), c[3]];
    };
    switch (mod.localName) {
      case 'alpha': c[3] = clamp(v); break;
      case 'alphaMod': c[3] = clamp(c[3] * v); break;
      case 'lumMod': hsl((h, s, l) => [h, s, l * v]); break;
      case 'lumOff': hsl((h, s, l) => [h, s, l + v]); break;
      case 'satMod': hsl((h, s, l) => [h, s * v, l]); break;
      case 'satOff': hsl((h, s, l) => [h, s + v, l]); break;
      case 'hueOff': hsl((h, s, l) => [h + (num(mod, 'val') ?? 0) / 21600000, s, l]); break;
      case 'comp': hsl((h, s, l) => [h + 0.5, s, l]); break;
      case 'gray': hsl((h, _s, l) => [h, 0, l]); break;
      case 'inv': each((x) => 1 - x); break;
      case 'shade': each((x) => toSrgb(toLinear(x) * v)); break;
      case 'tint': each((x) => toSrgb(toLinear(x) * v + 1 - v)); break;
    }
  }
  return c;
}

const bytes = (c: Rgba) => c.slice(0, 3).map((v) => Math.round(clamp(v) * 255));
export const toHex = (c: Rgba): string => `#${bytes(c).map((v) => v.toString(16).padStart(2, '0')).join('')}`;
const toCss = (c: Rgba): string => (c[3] >= 1 ? toHex(c) : `rgba(${bytes(c).join(', ')}, ${+c[3].toFixed(3)})`);

const FILL_TAGS = ['noFill', 'solidFill', 'gradFill', 'blipFill', 'pattFill', 'grpFill'];
export const fillElement = (parent: Element | undefined): Element | undefined =>
  parent && FILL_TAGS.includes(parent.localName) ? parent : kids(parent, ...FILL_TAGS)[0];

const stops = (el: Element) =>
  kids(kid(el, 'gsLst'), 'gs').sort((a, b) => (num(a, 'pos') ?? 0) - (num(b, 'pos') ?? 0));

/** One plain colour for text and lines; null = explicitly none, undefined = not given here. */
export function plainColor(parent: Element | undefined, colors: Colors): Rgba | null | undefined {
  const fill = fillElement(parent);
  if (!fill) return undefined;
  if (fill.localName === 'noFill') return null;
  if (fill.localName === 'gradFill') return readColor(stops(fill)[0], colors);
  return readColor(fill.localName === 'pattFill' ? kid(fill, 'fgClr') : fill, colors);
}

/** A CSS `background`; null = explicitly none, undefined = not given here (or a picture). */
export function cssFill(parent: Element | undefined, colors: Colors): string | null | undefined {
  const fill = fillElement(parent);
  if (fill?.localName === 'gradFill') {
    const list = stops(fill).flatMap((gs) => {
      const c = readColor(gs, colors);
      return c ? [`${toCss(c)} ${(num(gs, 'pos') ?? 0) / 1000}%`] : [];
    });
    if (list.length < 2) return list[0]?.split(' ')[0];
    const path = kid(fill, 'path');
    if (path) return `radial-gradient(${attr(path, 'path') === 'circle' ? 'circle' : 'ellipse'}, ${list.join(', ')})`;
    return `linear-gradient(${+((num(kid(fill, 'lin'), 'ang') ?? 0) / 60000 + 90).toFixed(2)}deg, ${list.join(', ')})`;
  }
  const color = fill?.localName === 'pattFill' ? readColor(kid(fill, 'bgClr'), colors) : plainColor(parent, colors);
  return color ? toCss(color) : color;
}

/** The relationship id of an embedded picture fill. */
export const blipEmbed = (blipFill: Element | undefined): string | undefined => relAttr(kid(blipFill, 'blip'), 'embed');
