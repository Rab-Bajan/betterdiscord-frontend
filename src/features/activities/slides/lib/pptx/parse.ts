/** .pptx → the drawable model. */
import type { Deck, ParsedDeck, Shape, Slide } from '../model';
import { blipEmbed, cssFill, fillElement, plainColor, readColor, toHex, type Colors } from './color';
import type { SlideWithText } from './compose';
import { Package, SlidesError, imageType, tooLarge } from './package';
import {
  blankLayout, context, inheritance, isLine, nonVisual, openSlide, place, shapeElements, type Context, type Link, type Part
} from './shapes';
import { levelStyles, paragraphText, readParagraphs } from './text';
import { all, attr, flag, kid, kids, num, relAttr } from './xml';

const ROUND = /^(round|flowChartAlternateProcess|flowChartTerminator|wedgeRoundRect|plaque)/;
const ELLIPSE = /^(ellipse|flowChartConnector|flowChartOr|flowChartSummingJunction|donut|wedgeEllipse|cloud|sun|smileyFace|pie|chord|arc)/;
const ANCHOR: Record<string, NonNullable<Shape['anchor']>> = { t: 'top', ctr: 'middle', b: 'bottom' };

/** Table cells of one slide. */
const MAX_CELLS = 3000;
/** Shapes, cells and text runs of the whole deck: each becomes at least one element on the page. */
const MAX_DRAWN = 60_000;
/** Milliseconds of actual work, whatever makes the file slow. */
const MAX_WORK = 8000;

/** Blob URLs for the raster images of the file, one per picture and crop. */
class Images {
  readonly urls: string[] = [];
  /** Crops still being cut. */
  readonly pending: Promise<void>[] = [];
  private readonly cache = new Map<string, string | undefined>();
  constructor(private readonly pkg: Package) {}

  private keep(blob: Blob): string {
    const url = URL.createObjectURL(blob);
    this.urls.push(url);
    return url;
  }

  /** The picture of a blipFill in `from`; linked and vector pictures give undefined. */
  url(from: string, blipFill: Element | undefined, done: (url: string) => void): void {
    const id = blipEmbed(blipFill);
    const target = id === undefined ? undefined : this.pkg.rels(from).find((r) => r.id === id && !r.external)?.target;
    const bytes = target === undefined ? undefined : this.pkg.files.get(target);
    const type = bytes && imageType(bytes);
    if (!bytes || !type) return;
    const blob = new Blob([bytes as Uint8Array<ArrayBuffer>], { type: `image/${type}` });
    if (!this.cache.has(target!)) this.cache.set(target!, this.keep(blob));
    done(this.cache.get(target!)!);

    const rect = kid(blipFill, 'srcRect');
    const [l, t, r, b] = ['l', 't', 'r', 'b'].map((side) => (num(rect, side) ?? 0) / 100000) as [number, number, number, number];
    if ((!l && !t && !r && !b) || l + r >= 1 || t + b >= 1 || typeof createImageBitmap === 'undefined' || typeof OffscreenCanvas === 'undefined') return;
    const key = `${target}|${l}|${t}|${r}|${b}`;
    const ready = this.cache.get(key);
    if (ready) return done(ready);
    this.pending.push((async () => {
      try {
        const image = await createImageBitmap(blob);
        const w = image.width * (1 - l - r), h = image.height * (1 - t - b);
        const scale = Math.min(1, 2400 / Math.max(w, h));
        const canvas = new OffscreenCanvas(Math.max(1, Math.round(w * scale)), Math.max(1, Math.round(h * scale)));
        canvas.getContext('2d')!.drawImage(image, -image.width * l * scale, -image.height * t * scale, image.width * scale, image.height * scale);
        image.close();
        const url = this.keep(await canvas.convertToBlob({ type: 'image/webp', quality: 0.92 }));
        this.cache.set(key, url);
        done(url);
      } catch { /* undecodable: the uncropped picture stays */ }
    })());
  }
}

/** A theme format (`fillRef`, `lnRef`, `bgRef`) with its colour. */
function themed(ref: Element | undefined, list: (idx: number) => Element | undefined, colors: Colors): { el: Element; colors: Colors } | undefined {
  const idx = num(ref, 'idx') ?? 0;
  const el = idx > 0 ? list(idx) : undefined;
  const ph = readColor(ref, colors);
  return el && { el, colors: ph ? { ...colors, ph } : colors };
}

const themeFill = (ctx: Context) => (idx: number) => (idx > 1000 ? ctx.theme.bgFills[idx - 1001] : ctx.theme.fills[idx - 1]);

function objectLabel(frame: Element): string {
  const data = kid(frame, 'graphic', 'graphicData');
  const uri = attr(data, 'uri') ?? '';
  if (/chart/i.test(uri)) return 'Diagram';
  if (/diagram/i.test(uri)) return 'SmartArt';
  if (/ole/i.test(uri)) return 'Beágyazott objektum';
  return 'Nem támogatott elem';
}

class Reader {
  readonly images: Images;
  private drawn = 0;
  private work = 0;
  private since = performance.now();
  constructor(pkg: Package) {
    this.images = new Images(pkg);
  }

  /** Counts what will be drawn and gives up on a file that is too much. */
  private spend(elements: number): void {
    this.drawn += elements;
    if (this.drawn > MAX_DRAWN || this.work + performance.now() - this.since > MAX_WORK) throw tooLarge();
  }

  /** Lets the page run when parsing has held it up for a while. */
  async breathe(): Promise<void> {
    const spent = performance.now() - this.since;
    if (spent < 50) return;
    this.work += spent;
    await new Promise((resolve) => setTimeout(resolve));
    this.since = performance.now();
  }

  /** The shapes of one part; `prefix` marks layout/master decoration. */
  async shapes(ctx: Context, part: Part, prefix?: 'l' | 'm'): Promise<Shape[]> {
    const out: Shape[] = [];
    let cells = 0;
    for (const { id, els, frame, groupFill } of shapeElements(kid(part.root, 'cSld', 'spTree'))) {
      const el = els[0]!;
      const nvPr = kids(el).find((c) => /^nv.*Pr$/.test(c.localName));
      if (flag(nonVisual(el), 'hidden') || (prefix && kid(nvPr, 'nvPr', 'ph'))) continue;
      const chain = inheritance(ctx, part, el);
      const { x, y, w, h, rotation } = place(chain, frame);
      const shape: Shape = { id: prefix ? prefix + id : id, kind: 'text', x, y, w, h, ...(rotation && { rotation }), ...(prefix && { locked: true }) };
      // The collections' own length: listing the elements would be the slow part.
      const count = (name: string) => el.getElementsByTagNameNS('*', name).length;
      cells += count('tc');
      if (cells > MAX_CELLS) throw tooLarge();
      this.spend(1 + ['tc', 'p', 'r', 'br', 'fld'].reduce((sum, name) => sum + count(name), 0));
      this.fill(shape, ctx, chain, el, groupFill);
      out.push(shape);
      await this.breathe();
    }
    return out;
  }

  private fill(shape: Shape, ctx: Context, chain: Link[], el: Element, groupFill: Element | undefined): void {
    const unsupported = (label: string) => Object.assign(shape, { kind: 'unsupported', label });
    if (el.localName === 'contentPart') return void unsupported('Kézírás');
    if (el.localName === 'graphicFrame') {
      const table = kid(el, 'graphic', 'graphicData', 'tbl');
      if (!table) return void unsupported(objectLabel(el));
      shape.kind = 'table';
      shape.rows = kids(table, 'tr').map((tr) => kids(tr, 'tc').map((tc) =>
        (flag(tc, 'hMerge') || flag(tc, 'vMerge') ? '' : kids(kid(tc, 'txBody'), 'p').map((p) => paragraphText(p, ctx)).join('\n'))));
      return;
    }

    if (!isLine(el)) this.area(shape, ctx, chain, groupFill);
    this.outline(shape, ctx, chain);
    if (el.localName === 'pic') {
      const nvPr = kid(el, 'nvPicPr', 'nvPr');
      if (kid(nvPr, 'videoFile') || all(el, 'media').length) return void unsupported('Videó');
      if (kids(nvPr, 'audioFile', 'wavAudioFile', 'audioCd', 'quickTimeFile').length) return void unsupported('Hang');
      shape.kind = 'image';
      const blipFill = kid(el, 'blipFill');
      this.images.url(chain[0]!.part.path, blipFill, (url) => { shape.imageUrl = url; });
      if (!shape.imageUrl) unsupported(relAttr(kid(blipFill, 'blip'), 'link') && !blipEmbed(blipFill) ? 'Külső kép' : 'Kép (nem támogatott formátum)');
      return;
    }
    if (isLine(el)) return;

    const body = kid(el, 'txBody');
    shape.paragraphs = readParagraphs(body, ctx, chain);
    const anchor = chain.map((l) => attr(kid(l.el, 'txBody', 'bodyPr'), 'anchor')).find(Boolean);
    shape.anchor = ANCHOR[anchor ?? 't'] ?? 'top';
  }

  private area(shape: Shape, ctx: Context, chain: Link[], groupFill: Element | undefined): void {
    const preset = chain.map((l) => attr(kid(l.el, 'spPr', 'prstGeom'), 'prst')).find(Boolean) ?? 'rect';
    shape.geometry = ELLIPSE.test(preset) ? 'ellipse' : ROUND.test(preset) ? 'roundRect' : 'rect';
    const link = chain.find((l) => fillElement(kid(l.el, 'spPr')));
    let fill = fillElement(kid(link?.el, 'spPr'));
    if (fill?.localName === 'grpFill') fill = groupFill;
    if (fill?.localName === 'blipFill') {
      this.images.url(link!.part.path, fill, (url) => { shape.imageUrl = url; });
      return;
    }
    const ref = fill || shape.kind !== 'text' ? undefined : themed(kid(chain[0]!.el, 'style', 'fillRef'), themeFill(ctx), ctx.colors);
    const css = ref ? cssFill(ref.el, ref.colors) : cssFill(fill, ctx.colors);
    if (css) shape.fill = css;
  }

  private outline(shape: Shape, ctx: Context, chain: Link[]): void {
    const lines = chain.map((l) => kid(l.el, 'spPr', 'ln'));
    const given = lines.map((ln) => plainColor(ln, ctx.colors)).find((c) => c !== undefined);
    if (given === null) return;
    const ref = themed(kid(chain[0]!.el, 'style', 'lnRef'), (idx) => ctx.theme.lines[idx - 1], ctx.colors);
    const color = given ?? (ref && (plainColor(ref.el, ref.colors) ?? ref.colors.ph));
    if (color) shape.line = toHex(color);
  }

  background(slide: Omit<Slide, 'id'>, ctx: Context): void {
    for (const part of [ctx.slide, ctx.layout, ctx.master]) {
      const bg = kid(part?.root, 'cSld', 'bg');
      if (!part || !bg) continue;
      const pr = kid(bg, 'bgPr');
      const ref = themed(kid(bg, 'bgRef'), themeFill(ctx), ctx.colors);
      const fill = pr ? fillElement(pr) : ref?.el;
      if (fill?.localName === 'blipFill') {
        this.images.url(pr ? part.path : ctx.theme.path, fill, (url) => { slide.backgroundImageUrl = url; });
      } else {
        const css = cssFill(fill, ref?.colors ?? ctx.colors);
        if (css) slide.background = css;
      }
      return;
    }
  }

  /** `own`: false for a blank slide, where only the layout and master show. */
  async slide(ctx: Context, own: boolean): Promise<Omit<SlideWithText, 'id'>> {
    const shows = (part: Part | undefined) => flag(part?.root, 'showMasterSp') !== false;
    const slide: Omit<SlideWithText, 'id'> = {
      background: '#ffffff',
      shapes: [
        ...(shows(ctx.slide) && shows(ctx.layout) && ctx.master ? await this.shapes(ctx, ctx.master, 'm') : []),
        ...(shows(ctx.slide) && ctx.layout ? await this.shapes(ctx, ctx.layout, 'l') : []),
        ...(own ? await this.shapes(ctx, ctx.slide) : [])
      ]
    };
    this.background(slide, ctx);
    const { align: _a, mark: _m, ...text } = levelStyles(ctx, [{ el: ctx.slide.root, part: ctx.slide }])(0);
    return { ...slide, text };
  }
}

/** Reads only what is drawn: XML and raster images, never embedded files or media. */
const DRAWABLE = /\.(xml|rels|png|jpe?g|jfif|gif|webp|bmp)$/i;

export async function parsePptx(bytes: Uint8Array): Promise<ParsedDeck> {
  let reader: Reader | undefined;
  const dispose = () => reader?.images.urls.splice(0).forEach((url) => URL.revokeObjectURL(url));
  try {
    const pkg = new Package(bytes, (name) => DRAWABLE.test(name));
    reader = new Reader(pkg);
    const size = kid(pkg.xml(pkg.presentationPath).documentElement, 'sldSz');
    const slides: Slide[] = [];
    for (const [i, { id }] of pkg.slides.entries()) {
      slides.push({ id, ...await reader.slide(openSlide(pkg, i), true) });
      await reader.breathe();
    }
    const layout = blankLayout(pkg);
    // The layout stands in for the slide: a blank slide adds nothing of its own.
    const blank = await reader.slide(context(pkg, { path: layout, root: pkg.xml(layout).documentElement }, 1, layout), false);
    await Promise.all(reader.images.pending);
    const deck: Deck = { width: num(size, 'cx') ?? 9144000, height: num(size, 'cy') ?? 6858000, slides, blank };
    return { deck, dispose };
  } catch (error) {
    dispose();
    throw error instanceof SlidesError ? error : new SlidesError('A bemutató nem olvasható: a fájl hibás.', { cause: error });
  }
}
