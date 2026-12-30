/** Which shapes a slide has, their ids, inheritance and geometry. Parse and export share this. */
import { SlidesError, parseXml, tooLarge, type Package } from './package';
import type { Colors } from './color';
import { attr, flag, kid, kids, num } from './xml';

export interface Part {
  path: string;
  root: Element;
}

export interface Theme {
  path: string;
  major: string;
  minor: string;
  fills: Element[];
  bgFills: Element[];
  lines: Element[];
}

/** One slide with everything it inherits from. */
export interface Context {
  pkg: Package;
  slide: Part;
  layout?: Part;
  master?: Part;
  theme: Theme;
  colors: Colors;
  /** 1-based, for slide number fields. */
  number: number;
}

/** The slide's document is the caller's own: it may be edited, and is freed when the caller drops it. */
export function openSlide(pkg: Package, index: number): Context {
  const path = pkg.slides[index]!.path;
  return context(pkg, { path, root: parseXml(pkg.files.get(path)).documentElement }, index + 1);
}

export function context(pkg: Package, slide: Part, number: number, layoutPath?: string): Context {
  const related = (from: string | undefined, type: string): string | undefined => {
    const target = from === undefined ? undefined : pkg.rels(from).find((r) => r.type === type && !r.external)?.target;
    return target !== undefined && pkg.files.has(target) ? target : undefined;
  };
  const part = (at: string | undefined): Part | undefined => (at === undefined ? undefined : { path: at, root: pkg.xml(at).documentElement });
  const layout = part(layoutPath ?? related(slide.path, 'slideLayout'));
  const master = part(related(layout?.path, 'slideMaster'));
  const themePath = related(master?.path, 'theme');
  const elements = themePath === undefined ? undefined : kid(pkg.xml(themePath).documentElement, 'themeElements');

  const scheme: Record<string, string> = {};
  for (const slot of kids(kid(elements, 'clrScheme'))) {
    const color = kids(slot)[0];
    scheme[slot.localName] = attr(color, 'lastClr') ?? attr(color, 'val') ?? '000000';
  }
  const override = [slide, layout].map((p) => kid(p?.root, 'clrMapOvr', 'overrideClrMapping')).find(Boolean);
  const map: Record<string, string> = { bg1: 'lt1', tx1: 'dk1', bg2: 'lt2', tx2: 'dk2' };
  for (const a of (override ?? kid(master?.root, 'clrMap'))?.attributes ?? []) map[a.localName] = a.value;

  const formats = kid(elements, 'fmtScheme');
  const font = (kind: string) => attr(kid(elements, 'fontScheme', kind, 'latin'), 'typeface') || 'Calibri';
  return {
    pkg, slide, number,
    ...(layout && { layout }),
    ...(master && { master }),
    colors: { scheme, map },
    theme: {
      path: themePath ?? '',
      major: font('majorFont'),
      minor: font('minorFont'),
      fills: kids(kid(formats, 'fillStyleLst')),
      bgFills: kids(kid(formats, 'bgFillStyleLst')),
      lines: kids(kid(formats, 'lnStyleLst'))
    }
  };
}

/** The layout an added blank slide gets: the "blank" one, else one without content placeholders. */
export function blankLayout(pkg: Package): string {
  const layouts = pkg.rels(pkg.presentationPath)
    .filter((r) => r.type === 'slideMaster' && pkg.files.has(r.target))
    .flatMap((m) => pkg.rels(m.target).filter((r) => r.type === 'slideLayout' && pkg.files.has(r.target)).map((r) => r.target));
  const root = (path: string) => pkg.xml(path).documentElement;
  const content = (path: string) => shapeElements(kid(root(path), 'cSld', 'spTree'))
    .some(({ els }) => !['dt', 'ftr', 'sldNum', undefined].includes(placeholder(els[0]!)?.type));
  const found = layouts.find((l) => attr(root(l), 'type') === 'blank') ?? layouts.find((l) => !content(l))
    ?? pkg.rels(pkg.slides[0]!.path).find((r) => r.type === 'slideLayout')?.target;
  if (!found) throw new SlidesError('A bemutató hibás: nincs benne diaelrendezés.');
  return found;
}

/** Maps group-child coordinates to the slide: an affine map for centres, plus total scale and rotation. */
export interface Frame {
  m: [number, number, number, number, number, number];
  sx: number;
  sy: number;
  rotation: number;
  mirrored: boolean;
}

const TOP: Frame = { m: [1, 0, 0, 1, 0, 0], sx: 1, sy: 1, rotation: 0, mirrored: false };

function groupFrame(parent: Frame, xfrm: Element | undefined): Frame {
  const off = kid(xfrm, 'off'), ext = kid(xfrm, 'ext'), chOff = kid(xfrm, 'chOff'), chExt = kid(xfrm, 'chExt');
  if (!off || !ext) return parent;
  const x = num(off, 'x') ?? 0, y = num(off, 'y') ?? 0, w = num(ext, 'cx') ?? 0, h = num(ext, 'cy') ?? 0;
  const sx = w / (num(chExt, 'cx') || w) || 1, sy = h / (num(chExt, 'cy') || h) || 1;
  const fx = flag(xfrm, 'flipH') ? -1 : 1, fy = flag(xfrm, 'flipV') ? -1 : 1;
  const rotation = (num(xfrm, 'rot') ?? 0) / 60000;
  const cos = Math.cos((rotation * Math.PI) / 180), sin = Math.sin((rotation * Math.PI) / 180);
  // centre + R · F · (S · (p − chOff) + off − centre)
  const cx = x + w / 2, cy = y + h / 2;
  const tx = fx * (x - cx - (num(chOff, 'x') ?? x) * sx), ty = fy * (y - cy - (num(chOff, 'y') ?? y) * sy);
  const [a, b, c, d, e, f] = [cos * fx * sx, sin * fx * sx, -sin * fy * sy, cos * fy * sy, cx + cos * tx - sin * ty, cy + sin * tx + cos * ty];
  const [A, B, C, D, E, F] = parent.m;
  const turn = rotation + (fy < 0 ? 180 : 0);
  return {
    m: [A * a + C * b, B * a + D * b, A * c + C * d, B * c + D * d, A * e + C * f + E, B * e + D * f + F],
    sx: parent.sx * sx,
    sy: parent.sy * sy,
    rotation: parent.rotation + (parent.mirrored ? -turn : turn),
    mirrored: parent.mirrored !== (fx * fy < 0)
  };
}

export interface ShapeElement {
  /** `p<cNvPr id>`. */
  id: string;
  /** The element to read, then its other version when it sits in an mc:AlternateContent. */
  els: Element[];
  /** What to remove to delete the shape. */
  outer: Element;
  frame: Frame;
  /** The nearest group's fill, for `grpFill`. */
  groupFill?: Element;
}

const DRAWN = ['sp', 'pic', 'graphicFrame', 'cxnSp', 'contentPart'];
const MAX_DEPTH = 40;
/** Per slide, layout or master. */
const MAX_SHAPES = 2000;

export const nonVisual = (el: Element): Element | undefined =>
  kid(kids(el).find((c) => /^nv.*Pr$/.test(c.localName)), 'cNvPr');

/** Every drawable of a shape tree in paint order, groups flattened. */
export function shapeElements(tree: Element | undefined): ShapeElement[] {
  const found: Omit<ShapeElement, 'id'>[] = [];
  const walk = (parent: Element, frame: Frame, groupFill: Element | undefined, depth: number): void => {
    for (const el of kids(parent)) {
      if (found.length >= MAX_SHAPES) throw tooLarge();
      const group = groupFill && { groupFill };
      if (DRAWN.includes(el.localName)) found.push({ els: [el], outer: el, frame, ...group });
      else if (el.localName === 'grpSp' && depth < MAX_DEPTH) {
        const pr = kid(el, 'grpSpPr');
        const fill = kids(pr, 'solidFill', 'gradFill', 'blipFill', 'pattFill', 'noFill')[0] ?? groupFill;
        walk(el, groupFrame(frame, kid(pr, 'xfrm')), fill, depth + 1);
      } else if (el.localName === 'AlternateContent') {
        const choice = kids(kids(el, 'Choice')[0], ...DRAWN)[0];
        const fallback = kids(kid(el, 'Fallback'), ...DRAWN)[0];
        // The fallback picture is what we can draw of ink, 3D models or equations.
        const els = (fallback?.localName === 'pic' ? [fallback, choice] : [choice, fallback]).filter((e) => e !== undefined);
        if (els.length) found.push({ els, outer: el, frame, ...group });
      }
    }
  };
  if (tree) walk(tree, TOP, undefined, 0);

  // cNvPr ids should be unique but often are not; repeated ones get the next free number, always the same way.
  const raw = found.map((s) => attr(nonVisual(s.els[0]!), 'id') ?? '');
  const used = new Set<string>();
  let next = Math.max(0, ...raw.filter((id) => /^\d{1,9}$/.test(id)).map(Number));
  return found.map((shape, i) => {
    const id = /^\d{1,10}$/.test(raw[i]!) && !used.has(raw[i]!) ? raw[i]! : String(++next);
    used.add(id);
    return { ...shape, id: `p${id}` };
  });
}

export function placeholder(el: Element): { type: string; idx: string } | undefined {
  const ph = kid(kids(el).find((c) => /^nv.*Pr$/.test(c.localName)), 'nvPr', 'ph');
  return ph && { type: attr(ph, 'type') ?? 'obj', idx: attr(ph, 'idx') ?? '0' };
}

export interface Link {
  el: Element;
  part: Part;
}

const byType = (type: string): string =>
  type === 'title' || type === 'ctrTitle' ? 'title' : type === 'dt' || type === 'ftr' || type === 'sldNum' ? type : 'body';

/** The placeholders of a layout or master, read once: every shape of every slide looks through them. */
const placeholders = new WeakMap<Element, { e: Element; ph: { type: string; idx: string } }[]>();

/** The shape and the layout/master placeholders it inherits from, nearest first. */
export function inheritance(ctx: Context, part: Part, el: Element): Link[] {
  const own = placeholder(el);
  const chain: Link[] = [{ el, part }];
  if (!own || part !== ctx.slide) return chain;
  const type = byType(own.type);
  for (const from of [ctx.layout, ctx.master]) {
    if (!from) continue;
    let list = placeholders.get(from.root);
    if (!list) {
      list = kids(kid(from.root, 'cSld', 'spTree'), 'sp', 'pic').flatMap((e) => {
        const ph = placeholder(e);
        return ph ? [{ e, ph }] : [];
      });
      if (list.length > MAX_SHAPES) throw tooLarge();
      placeholders.set(from.root, list);
    }
    const match = (from === ctx.layout && type === 'body' ? list.find(({ ph }) => ph.idx === own.idx && byType(ph.type) === 'body') : undefined)
      ?? list.find(({ ph }) => byType(ph.type) === type && (from === ctx.master || type !== 'body' || ph.type === own.type));
    if (match) chain.push({ el: match.e, part: from });
  }
  return chain;
}

export interface Box {
  x: number;
  y: number;
  w: number;
  h: number;
}

export interface Placed extends Box {
  rotation: number;
  /** Position in the shape's own (group) coordinates. */
  raw: Box;
  frame: Frame;
  /** The xfrm it came from, maybe an inherited one. */
  xfrm: Element | undefined;
  /** A diagonal line, shown as a flat box of its length, rotated. */
  diagonal: boolean;
}

export const xfrmOf = (el: Element): Element | undefined => kid(el, 'spPr', 'xfrm') ?? kid(el, 'xfrm');

export const isLine = (el: Element): boolean =>
  el.localName === 'cxnSp' || ['line', 'straightConnector1'].includes(attr(kid(el, 'spPr', 'prstGeom'), 'prst') ?? '');

export function place(chain: Link[], frame: Frame): Placed {
  const xfrm = chain.map((l) => xfrmOf(l.el)).find((x) => kid(x, 'off') && kid(x, 'ext'));
  const off = kid(xfrm, 'off'), ext = kid(xfrm, 'ext');
  const raw = { x: num(off, 'x') ?? 0, y: num(off, 'y') ?? 0, w: num(ext, 'cx') ?? 0, h: num(ext, 'cy') ?? 0 };
  const [a, b, c, d, e, f] = frame.m;
  const px = raw.x + raw.w / 2, py = raw.y + raw.h / 2;
  const cx = a * px + c * py + e, cy = b * px + d * py + f;
  let w = raw.w * frame.sx, h = raw.h * frame.sy;
  let own = (num(xfrm, 'rot') ?? 0) / 60000;
  const diagonal = isLine(chain[0]!.el) && w > 0 && h > 0;
  if (diagonal) {
    const angle = (Math.atan2(h, w) * 180) / Math.PI;
    own += flag(xfrm, 'flipH') !== flag(xfrm, 'flipV') && (flag(xfrm, 'flipH') || flag(xfrm, 'flipV')) ? -angle : angle;
    w = Math.hypot(w, h);
    h = 0;
  }
  const rotation = (((frame.rotation + (frame.mirrored ? -own : own)) % 360) + 360) % 360;
  return {
    x: Math.round(cx - w / 2), y: Math.round(cy - h / 2), w: Math.round(w), h: Math.round(h),
    rotation: +rotation.toFixed(3), raw, frame, xfrm, diagonal
  };
}

/** The inverse of `place` for a new box on the slide. */
export function unplace(placed: Placed, box: Box): Box {
  const { frame, raw } = placed;
  const [a, b, c, d, e, f] = frame.m;
  const det = a * d - b * c || 1;
  const cx = box.x + box.w / 2 - e, cy = box.y + box.h / 2 - f;
  const stretch = placed.diagonal ? box.w / (placed.w || 1) : 0;
  const w = placed.diagonal ? raw.w * stretch : box.w / frame.sx, h = placed.diagonal ? raw.h * stretch : box.h / frame.sy;
  const px = (d * cx - c * cy) / det, py = (a * cy - b * cx) / det;
  return { x: Math.round(px - w / 2), y: Math.round(py - h / 2), w: Math.max(0, Math.round(w)), h: Math.max(0, Math.round(h)) };
}
