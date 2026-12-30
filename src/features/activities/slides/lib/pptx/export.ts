/** Writes the shared edits into the original .pptx. Parts nobody edited keep their bytes. */
import { zipSync, type Zippable } from 'fflate';
import type { DeckState, ShapePatch, SlideEntry, TextStyle } from '../ops';
import { addedBox } from './compose';
import { Package, SlidesError, imageType, parseXml, readRels, relativeTarget, relsPath, serializeXml } from './package';
import { blankLayout, inheritance, nonVisual, openSlide, place, shapeElements, unplace, xfrmOf, type Context, type ShapeElement } from './shapes';
import { alignText, OBJECT, editRuns, isLink, isObject, paragraphText, runElements, runText } from './text';
import { all, attr, kid, kids, namespaces, num, relAttr, xmlAttr, xmlText } from './xml';

type LoadImage = (src: string) => Promise<Uint8Array>;

const RELS_NS = 'http://schemas.openxmlformats.org/package/2006/relationships';
const TYPES_NS = 'http://schemas.openxmlformats.org/package/2006/content-types';
const SLIDE_TYPE = 'application/vnd.openxmlformats-officedocument.presentationml.slide+xml';
/** What a duplicated slide shares with its original; every other part it refers to is copied with it. */
const SHARED = ['slideLayout', 'slideMaster', 'notesMaster', 'theme', 'image', 'media', 'video', 'audio', 'slide', 'font'];
const PACKED = /\.(png|jpe?g|gif|webp|mp4|m4a|m4v|mov|mp3|wmv|wma|avi|zip|xlsx|docx|pptx)$/i;
const FILLS = ['noFill', 'solidFill', 'gradFill', 'blipFill', 'pattFill', 'grpFill'];
const ALGN = { left: 'l', center: 'ctr', right: 'r', justify: 'just' } as const;

/** A child element in its parent's DrawingML namespace. */
const make = (near: Element, name: string, attrs: Record<string, string | number> = {}): Element => {
  const el = near.ownerDocument.createElementNS(namespaces(near.ownerDocument.documentElement).a, `a:${name}`);
  for (const [key, value] of Object.entries(attrs)) el.setAttribute(key, String(value));
  return el;
};

// ---- text ----

function styleRun(pr: Element, style: TextStyle): void {
  if (style.bold !== undefined) pr.setAttribute('b', style.bold ? '1' : '0');
  if (style.italic !== undefined) pr.setAttribute('i', style.italic ? '1' : '0');
  if (style.size !== undefined) pr.setAttribute('sz', String(Math.max(100, Math.min(400000, Math.round(style.size * 100)))));
  if (style.color !== undefined) {
    kids(pr, ...FILLS).forEach((el) => el.remove());
    const fill = make(pr, 'solidFill');
    fill.append(make(pr, 'srgbClr', { val: style.color.slice(1).toUpperCase() }));
    // Schema order: ln, fill, effects, fonts, links.
    const ln = kid(pr, 'ln');
    if (ln) ln.after(fill);
    else pr.prepend(fill);
  }
}

function styleText(body: Element, style: TextStyle): void {
  for (const p of kids(body, 'p')) {
    if (style.align) {
      let pPr = kid(p, 'pPr');
      if (!pPr) p.prepend((pPr = make(p, 'pPr')));
      pPr.setAttribute('algn', ALGN[style.align]);
    }
    const runs = runElements(p).filter((r) => !isObject(r));
    for (const r of runs) {
      let rPr = kid(r, 'rPr');
      if (!rPr) r.prepend((rPr = make(p, 'rPr')));
      styleRun(rPr, style);
    }
    let end = kid(p, 'endParaRPr');
    if (!end && !runs.length) p.append((end = make(p, 'endParaRPr')));
    if (end) styleRun(end, style);
  }
  // The shown size already contains PowerPoint's shrink-to-fit; a chosen size is meant as is.
  if (style.size !== undefined) kid(body, 'bodyPr', 'normAutofit')?.removeAttribute('fontScale');
}

/** The paragraph `from` with new text: its pPr, and its runs as far as the text still has them. */
function writeParagraph(near: Element, from: Element | undefined, text: string, ctx?: Context, loose?: boolean, kept?: Set<Element>): Element {
  const p = make(near, 'p');
  const pPr = kid(from, 'pPr'), end = kid(from, 'endParaRPr');
  const runs = from ? runElements(from) : [];
  if (pPr) p.append(pPr.cloneNode(true));
  const rPr = (run: Element | undefined): Element[] => {
    const source = run ? kid(run, 'rPr') : end;
    if (!source) return [];
    const copy = make(near, 'rPr');
    for (const a of source.attributes) copy.setAttributeNS(a.namespaceURI, a.name, a.value);
    copy.append(...[...source.childNodes].map((c) => c.cloneNode(true)));
    return [copy];
  };
  const old = ctx ? runs.map((r) => ({ text: runText(r, ctx), link: isLink(r) })) : [];
  const pieces = editRuns(old, text, loose);
  for (const piece of pieces) {
    const run = runs[piece.from];
    const object = run && isObject(run);
    if (run && !(object && kept?.has(run)) && piece.text && piece.text === old[piece.from]!.text) {
      if (object) kept?.add(run);
      p.append(run.cloneNode(true));
      continue;
    }
    xmlText(piece.text).split('\n').forEach((line, i) => {
      if (i) {
        const br = make(near, 'br');
        br.append(...rPr(run));
        p.append(br);
      }
      // An object that came here from another paragraph gets a run of its own; writeText puts the object there.
      for (const part of line.split(/(\ufffc)/)) {
        if (!part) continue;
        const r = make(near, 'r'), t = make(near, 't');
        t.textContent = part;
        r.append(...rPr(run), t);
        p.append(r);
      }
    });
  }
  if (end) p.append(end.cloneNode(true));
  else if (!text) {
    const look = rPr(runs[pieces[0]!.from])[0];
    if (look) {
      const copy = make(near, 'endParaRPr');
      for (const a of look.attributes) copy.setAttributeNS(a.namespaceURI, a.name, a.value);
      copy.append(...look.childNodes);
      p.append(copy);
    }
  }
  return p;
}

/** True when a paragraph changed. */
function writeText(body: Element, text: string[], ctx: Context): boolean {
  const old = kids(body, 'p');
  const aligned = alignText(old.length ? old.map((p) => paragraphText(p, ctx)) : [''], text);
  if (aligned.length === old.length && aligned.every((a) => a.same)) return false;
  const kept = new Set<Element>();
  const next = aligned.map((a) => {
    const same = a.same ? old[a.from] : undefined;
    if (same) runElements(same).filter(isObject).forEach((el) => kept.add(el));
    return same ?? writeParagraph(body, old[a.from], a.text, ctx, a.loose, kept);
  });
  const moved = old.flatMap((p) => runElements(p).filter((el) => isObject(el) && !kept.has(el)));
  for (const r of next.flatMap(runElements)) {
    if (isObject(r) || kid(r, 't')?.textContent !== OBJECT) continue;
    const object = moved.shift();
    if (object) r.replaceWith(object.cloneNode(true));
    else r.remove();
  }
  old.forEach((p) => p.remove());
  body.append(...next);
  return true;
}

// ---- shapes ----

function setGeometry(shape: ShapeElement, patch: ShapePatch, ctx: Context): boolean {
  const placed = place(inheritance(ctx, ctx.slide, shape.els[0]!), shape.frame);
  const box = { x: patch.x ?? placed.x, y: patch.y ?? placed.y, w: patch.w ?? placed.w, h: patch.h ?? placed.h };
  if (box.x === placed.x && box.y === placed.y && box.w === placed.w && box.h === placed.h) return false;
  const next = unplace(placed, box);
  for (const el of shape.els) {
    let xfrm = xfrmOf(el);
    if (!xfrm) {
      const spPr = kid(el, 'spPr');
      if (!spPr) continue;
      xfrm = make(el, 'xfrm');
      for (const name of ['rot', 'flipH', 'flipV']) {
        const value = attr(placed.xfrm, name);
        if (value !== undefined) xfrm.setAttribute(name, value);
      }
      spPr.prepend(xfrm);
    }
    const old = kid(xfrm, 'ext');
    const scale = { w: next.w / (num(old, 'cx') || next.w || 1), h: next.h / (num(old, 'cy') || next.h || 1) };
    kids(xfrm, 'off', 'ext').forEach((e) => e.remove());
    xfrm.prepend(make(el, 'off', { x: next.x, y: next.y }), make(el, 'ext', { cx: next.w, cy: next.h }));
    // A table is as large as its columns and rows, whatever its frame says.
    const table = kid(el, 'graphic', 'graphicData', 'tbl');
    for (const [list, name, by] of [[kids(kid(table, 'tblGrid'), 'gridCol'), 'w', scale.w], [kids(table, 'tr'), 'h', scale.h]] as const) {
      if (by !== 1) list.forEach((e) => e.setAttribute(name, String(Math.round((num(e, name) ?? 0) * by))));
    }
  }
  return true;
}

/** Removes the animations whose target matches, with the containers that would be left empty. */
function pruneTiming(root: Element, hit: (target: Element) => boolean): void {
  const timing = kid(root, 'timing');
  if (!timing) return;
  for (const target of all(timing, 'spTgt').filter(hit)) {
    let node: Element | null = target;
    while (node && node !== timing) {
      const list: Element | null = node.parentElement;
      if (list && /^(childTnLst|subTnLst|tnLst)$/.test(list.localName)) {
        node.remove();
        if (list.children.length) break;
        if (list.localName === 'subTnLst') {
          list.remove();
          break;
        }
      }
      node = list;
    }
  }
  const builds = kid(timing, 'bldLst');
  kids(builds).filter((b) => hit(b)).forEach((b) => b.remove());
  if (builds && !builds.children.length) builds.remove();
  const list = kid(timing, 'tnLst');
  if (list && !list.children.length) timing.remove();
}

function deleteShape(root: Element, shape: ShapeElement): void {
  const id = attr(nonVisual(shape.els[0]!), 'id');
  shape.outer.remove();
  pruneTiming(root, (t) => attr(t, 'spid') === id);
  for (const name of ['stCxn', 'endCxn']) all(root, name).filter((c) => attr(c, 'id') === id).forEach((c) => c.remove());
}

function patchShape(root: Element, shape: ShapeElement, patch: ShapePatch, ctx: Context): boolean {
  let changed = setGeometry(shape, patch, ctx);
  const textOf = (el: Element) => kids(kid(el, 'txBody'), 'p').map((p) => paragraphText(p, ctx)).join('\n');
  const shown = textOf(shape.els[0]!);
  for (const el of shape.els) {
    if (el.localName !== 'sp' || !(patch.text || patch.style)) continue;
    let body = kid(el, 'txBody');
    if (!body) {
      body = el.ownerDocument.createElementNS(el.namespaceURI, `${el.prefix ? `${el.prefix}:` : ''}txBody`);
      body.append(make(el, 'bodyPr'), make(el, 'lstStyle'), make(el, 'p'));
      (kid(el, 'style') ?? kid(el, 'spPr'))?.after(body);
    }
    // The fallback of an equation box is a picture of it, not the same text: leave that alone.
    if (patch.text && (el === shape.els[0] || textOf(el) === shown) && writeText(body, patch.text, ctx)) {
      changed = true;
      const id = attr(nonVisual(el), 'id'), count = kids(body, 'p').length;
      pruneTiming(root, (t) => attr(t, 'spid') === id && all(t, 'pRg').some((r) => (num(r, 'end') ?? 0) >= count));
    }
    if (patch.style && Object.keys(patch.style).length) {
      changed = true;
      styleText(body, patch.style);
    }
  }
  return changed;
}

/** An element from markup written with the usual prefixes. */
function fragment(root: Element, markup: string): Element {
  const ns = namespaces(root);
  const doc = parseXml(new TextEncoder().encode(`<x xmlns:p="${ns.p}" xmlns:a="${ns.a}" xmlns:r="${ns.r}">${markup}</x>`));
  return root.ownerDocument.importNode(doc.documentElement.firstElementChild!, true);
}

// ---- package ----

class Writer {
  readonly files: Map<string, Uint8Array>;
  private readonly types: Document;
  private readonly media = new Map<string, Promise<string>>();
  /** `http://…/relationships/`, in the file's own flavour. */
  private readonly relBase: string;

  constructor(readonly pkg: Package, private readonly loadImage: LoadImage) {
    this.files = new Map(pkg.files);
    this.types = parseXml(pkg.files.get('[Content_Types].xml'));
    this.relBase = `${namespaces(pkg.xml(pkg.presentationPath).documentElement).r}/`;
  }

  freeName(like: string): string {
    const [, stem, ext] = /^(.*?)\d*(\.[^./]*)$/.exec(like) ?? [, like, ''];
    const taken = new Set([...this.files.keys()].map((n) => n.toLowerCase()));
    for (let n = 1; ; n++) if (!taken.has(`${stem}${n}${ext}`.toLowerCase())) return `${stem}${n}${ext}`;
  }

  private override(path: string): Element | undefined {
    return kids(this.types.documentElement, 'Override').find((o) => attr(o, 'PartName')?.toLowerCase() === `/${path}`.toLowerCase());
  }

  private setType(path: string, type: string): void {
    const el = this.types.createElementNS(TYPES_NS, 'Override');
    el.setAttribute('PartName', `/${path}`);
    el.setAttribute('ContentType', type);
    this.types.documentElement.append(el);
  }

  addSlide(like: string): string {
    const path = this.freeName(like);
    this.files.set(path, new Uint8Array());
    this.setType(path, SLIDE_TYPE);
    return path;
  }

  relsDoc(path: string): Document {
    return parseXml(this.files.get(relsPath(path)) ?? new TextEncoder().encode(`<Relationships xmlns="${RELS_NS}"/>`));
  }

  /** Returns the new relationship's id. */
  addRel(from: string, type: string, target: string): string {
    const doc = this.relsDoc(from);
    const ids = kids(doc.documentElement).map((r) => attr(r, 'Id'));
    let n = ids.length + 1;
    while (ids.includes(`rId${n}`)) n++;
    const el = doc.createElementNS(RELS_NS, 'Relationship');
    el.setAttribute('Id', `rId${n}`);
    el.setAttribute('Type', this.relBase + type);
    el.setAttribute('Target', relativeTarget(from, target));
    doc.documentElement.append(el);
    this.files.set(relsPath(from), serializeXml(doc));
    return `rId${n}`;
  }

  /** Copies a part and everything that belongs to it alone. */
  clone(path: string, done = new Map<string, string>()): string {
    const known = done.get(path);
    if (known) return known;
    const to = this.freeName(path);
    done.set(path, to);
    this.files.set(to, this.pkg.files.get(path)!);
    const type = attr(this.override(path), 'ContentType');
    if (type) this.setType(to, type);
    if (!this.pkg.files.has(relsPath(path))) return to;

    const doc = parseXml(this.pkg.files.get(relsPath(path)));
    const rels = this.pkg.rels(path);
    kids(doc.documentElement, 'Relationship').forEach((el, i) => {
      const rel = rels[i]!;
      if (rel.external || !this.pkg.files.has(rel.target)) return;
      // Comments have ids of their own and stay with the original slide.
      if (rel.type === 'comments') el.remove();
      else if (done.has(rel.target) || !SHARED.includes(rel.type)) el.setAttribute('Target', relativeTarget(to, this.clone(rel.target, done)));
    });
    this.files.set(relsPath(to), serializeXml(doc));
    return to;
  }

  /** The part holding an uploaded picture; the same picture is stored once. */
  image(src: string): Promise<string> {
    let part = this.media.get(src);
    if (!part) this.media.set(src, (part = this.storeImage(src)));
    return part;
  }

  private async storeImage(src: string): Promise<string> {
    let bytes: Uint8Array;
    let type: ReturnType<typeof imageType>;
    try {
      bytes = await this.loadImage(src);
      type = imageType(bytes);
      if (type === 'webp') {
        // PowerPoint cannot be relied on to show webp.
        const image = await createImageBitmap(new Blob([bytes as Uint8Array<ArrayBuffer>], { type: 'image/webp' }));
        const canvas = new OffscreenCanvas(image.width, image.height);
        canvas.getContext('2d')!.drawImage(image, 0, 0);
        image.close();
        bytes = new Uint8Array(await (await canvas.convertToBlob({ type: 'image/png' })).arrayBuffer());
        type = 'png';
      }
    } catch (error) {
      throw new SlidesError('Az egyik beszúrt kép nem tölthető be, ezért a bemutató nem menthető. Töröld a képet, vagy próbáld újra.', { cause: error });
    }
    if (!type) throw new SlidesError('Az egyik beszúrt kép formátuma nem támogatott, ezért a bemutató nem menthető.');
    const path = this.freeName(`ppt/media/image.${type}`);
    this.files.set(path, bytes);
    if (!kids(this.types.documentElement, 'Default').some((d) => attr(d, 'Extension')?.toLowerCase() === type)) {
      const el = this.types.createElementNS(TYPES_NS, 'Default');
      el.setAttribute('Extension', type);
      el.setAttribute('ContentType', `image/${type}`);
      this.types.documentElement.prepend(el);
    }
    return path;
  }

  /** Drops links that point to removed slides; a dangling one makes PowerPoint repair the file. */
  unlink(removed: Set<string>): void {
    for (const name of [...this.files.keys()]) {
      const match = /^(.*\/)?_rels\/([^/]+)\.rels$/.exec(name);
      if (!match) continue;
      const from = `${match[1] ?? ''}${match[2]}`;
      if (!this.files.has(from) || removed.has(from)) continue;
      const dead = new Set(readRels(this.files, from).filter((r) => !r.external && removed.has(r.target)).map((r) => r.id));
      if (!dead.size) continue;
      const rels = this.relsDoc(from);
      kids(rels.documentElement).filter((r) => dead.has(attr(r, 'Id') ?? '')).forEach((r) => r.remove());
      this.files.set(name, serializeXml(rels));
      const doc = parseXml(this.files.get(from));
      for (const el of all(doc, '*')) if (dead.has(relAttr(el) ?? '')) el.remove();
      this.files.set(from, serializeXml(doc));
    }
  }

  private reachable(files: Map<string, Uint8Array>): Set<string> {
    const seen = new Set<string>(['']);
    for (const path of seen) for (const rel of readRels(files, path)) if (!rel.external && files.has(rel.target)) seen.add(rel.target);
    return seen;
  }

  /** Removes the slides and whatever only they used. */
  remove(slides: string[]): void {
    if (!slides.length) return;
    const before = this.reachable(this.files);
    this.unlink(new Set(slides));
    const drop = (path: string) => {
      this.files.delete(path);
      this.files.delete(relsPath(path));
      this.override(path)?.remove();
    };
    slides.forEach(drop);
    const after = this.reachable(this.files);
    for (const path of before) if (path && !after.has(path)) drop(path);
  }

  zip(): Uint8Array {
    if ([...this.files.keys()].some((n) => !this.pkg.files.has(n)) || [...this.pkg.files.keys()].some((n) => !this.files.has(n))) {
      this.files.set('[Content_Types].xml', serializeXml(this.types));
    }
    const out: Zippable = {};
    for (const [name, bytes] of this.files) out[name] = [bytes, { level: PACKED.test(name) ? 0 : 6 }];
    return zipSync(out);
  }
}

// ---- slides ----

async function addShapes(writer: Writer, path: string, root: Element, entry: SlideEntry, state: DeckState, deck: { w: number; h: number }): Promise<boolean> {
  const patches = state.patches[entry.id];
  const added = (state.added[entry.id] ?? []).filter((s) => !patches?.[s.id]?.deleted);
  const tree = kid(root, 'cSld', 'spTree');
  if (!added.length || !tree) return false;
  let id = Math.max(1, ...all(root, 'cNvPr').map((c) => num(c, 'id') ?? 0).filter((n) => n < 2 ** 31 - 1000));
  for (const shape of added) {
    const patch = patches?.[shape.id];
    const { x, y, w, h } = addedBox(patch, deck.w, deck.h);
    const geometry = `<a:xfrm><a:off x="${x}" y="${y}"/><a:ext cx="${w}" cy="${h}"/></a:xfrm><a:prstGeom prst="rect"><a:avLst/></a:prstGeom>`;
    id++;
    let el: Element;
    if (shape.kind === 'image') {
      if (!shape.src) continue;
      const rel = writer.addRel(path, 'image', await writer.image(shape.src));
      el = fragment(root, `<p:pic><p:nvPicPr><p:cNvPr id="${id}" name="Kép ${id}"/><p:cNvPicPr/><p:nvPr/></p:nvPicPr>`
        + `<p:blipFill><a:blip r:embed="${xmlAttr(rel)}"/><a:stretch><a:fillRect/></a:stretch></p:blipFill><p:spPr>${geometry}</p:spPr></p:pic>`);
    } else {
      el = fragment(root, `<p:sp><p:nvSpPr><p:cNvPr id="${id}" name="Szövegdoboz ${id}"/><p:cNvSpPr txBox="1"/><p:nvPr/></p:nvSpPr>`
        + `<p:spPr>${geometry}<a:noFill/></p:spPr><p:txBody><a:bodyPr wrap="square"><a:noAutofit/></a:bodyPr><a:lstStyle/></p:txBody></p:sp>`);
      const body = kid(el, 'txBody')!;
      for (const line of alignText([''], patch?.text ?? [''])) body.append(writeParagraph(root, undefined, line.text));
      if (patch?.style) styleText(body, patch.style);
    }
    const ext = kid(tree, 'extLst');
    if (ext) ext.before(el);
    else tree.append(el);
  }
  return true;
}

async function writeSlide(writer: Writer, index: number, path: string, entry: SlideEntry, state: DeckState, deck: { w: number; h: number }): Promise<void> {
  const copy = path !== writer.pkg.slides[index]!.path;
  const patches = state.patches[entry.id] ?? {};
  if (!copy && !Object.keys(patches).length && !state.added[entry.id]?.length) return;
  const ctx = openSlide(writer.pkg, index);
  const root = ctx.slide.root;
  let changed = false;
  if (copy) {
    for (const el of [...all(root, 'commentRel'), ...all(root, 'creationId')]) {
      const ext = el.parentElement!, list = ext.parentElement!;
      ext.remove();
      if (!list.children.length) list.remove();
      changed = true;
    }
  }
  const shapes = shapeElements(kid(root, 'cSld', 'spTree'));
  for (const shape of shapes) {
    const patch = patches[shape.id];
    if (patch && !patch.deleted) changed = patchShape(root, shape, patch, ctx) || changed;
  }
  for (const shape of shapes) {
    if (!patches[shape.id]?.deleted) continue;
    deleteShape(root, shape);
    changed = true;
  }
  changed = (await addShapes(writer, path, root, entry, state, deck)) || changed;
  if (changed) writer.files.set(path, serializeXml(root.ownerDocument));
}

/**
 * Sections are consecutive runs of slides. The largest set of slides still in section order stays put;
 * the others (moved or new) join the slide before them, or at the very front the one after.
 */
export function sectionOf(old: readonly (number | undefined)[]): number[] {
  const best = old.map(() => 0), previous = old.map(() => -1);
  let last = -1;
  old.forEach((section, i) => {
    if (section === undefined) return;
    best[i] = 1;
    for (let k = 0; k < i; k++) {
      if (old[k] !== undefined && old[k]! <= section && best[k]! >= best[i]!) {
        best[i] = best[k]! + 1;
        previous[i] = k;
      }
    }
    if (last < 0 || best[i]! > best[last]!) last = i;
  });
  const kept = new Set<number>();
  for (let i = last; i >= 0; i = previous[i]!) kept.add(i);
  let current = old[Math.min(...kept)] ?? 0;
  return old.map((section, i) => (kept.has(i) ? (current = section!) : current));
}

/** Slide list, sections and custom shows for the new order. `slides`: part per entry. */
function writePresentation(writer: Writer, state: DeckState, slides: string[]): void {
  const { pkg } = writer;
  const path = pkg.presentationPath;
  const doc = parseXml(pkg.files.get(path));
  const root = doc.documentElement;
  const list = kid(root, 'sldIdLst')!;
  const old = new Map(kids(list, 'sldId').map((el) => [`s${attr(el, 'id')}`, el]));
  const r = namespaces(root).r;
  let nextId = Math.max(255, ...[...old.values()].map((el) => num(el, 'id') ?? 0));

  const section = new Map<string, number>();
  const sections = all(root, 'section').filter((s) => s.parentElement?.localName === 'sectionLst');
  sections.forEach((s, i) => kids(kid(s, 'sldIdLst'), 'sldId').forEach((el) => section.set(`s${attr(el, 'id')}`, i)));
  const members: string[][] = sections.map(() => []);
  const place = sectionOf(state.slides.map((entry) => section.get(entry.id)));

  const next = state.slides.map((entry, i) => {
    let el = entry.id === entry.source ? old.get(entry.id) : undefined;
    if (!el) {
      el = doc.createElementNS(root.namespaceURI, `${root.prefix ? `${root.prefix}:` : ''}sldId`);
      el.setAttribute('id', String(++nextId));
      el.setAttributeNS(r, 'r:id', writer.addRel(path, 'slide', slides[i]!));
    }
    members[place[i]!]?.push(attr(el, 'id')!);
    return el;
  });
  list.replaceChildren(...next);

  sections.forEach((s, i) => {
    const ids = kid(s, 'sldIdLst');
    if (!ids) return;
    ids.replaceChildren(...members[i]!.map((id) => {
      const el = doc.createElementNS(s.namespaceURI, `${s.prefix ? `${s.prefix}:` : ''}sldId`);
      el.setAttribute('id', id);
      return el;
    }));
  });
  writer.files.set(path, serializeXml(doc));
}

export async function exportPptx(bytes: Uint8Array, state: DeckState, loadImage: LoadImage): Promise<Uint8Array> {
  try {
    const pkg = new Package(bytes);
    const writer = new Writer(pkg, loadImage);
    const size = kid(pkg.xml(pkg.presentationPath).documentElement, 'sldSz');
    const deck = { w: num(size, 'cx') ?? 9144000, h: num(size, 'cy') ?? 6858000 };

    const parts: string[] = [];
    for (const entry of state.slides) {
      const index = pkg.slides.findIndex((s) => s.id === entry.source);
      if (index >= 0) {
        const original = pkg.slides[index]!.path;
        const path = entry.id === entry.source ? original : writer.clone(original);
        parts.push(path);
        await writeSlide(writer, index, path, entry, state, deck);
        continue;
      }
      const path = writer.addSlide(pkg.slides[0]!.path);
      parts.push(path);
      writer.addRel(path, 'slideLayout', blankLayout(pkg));
      const ns = namespaces(pkg.xml(pkg.presentationPath).documentElement);
      const doc = parseXml(new TextEncoder().encode(
        `<p:sld xmlns:a="${ns.a}" xmlns:r="${ns.r}" xmlns:p="${ns.p}"><p:cSld><p:spTree><p:nvGrpSpPr><p:cNvPr id="1" name=""/><p:cNvGrpSpPr/><p:nvPr/></p:nvGrpSpPr>`
        + '<p:grpSpPr><a:xfrm><a:off x="0" y="0"/><a:ext cx="0" cy="0"/><a:chOff x="0" y="0"/><a:chExt cx="0" cy="0"/></a:xfrm></p:grpSpPr></p:spTree></p:cSld>'
        + '<p:clrMapOvr><a:masterClrMapping/></p:clrMapOvr></p:sld>'));
      await addShapes(writer, path, doc.documentElement, entry, state, deck);
      writer.files.set(path, serializeXml(doc));
    }

    const same = state.slides.length === pkg.slides.length && state.slides.every((s, i) => s.id === pkg.slides[i]!.id);
    if (!same) writePresentation(writer, state, parts);
    writer.remove(pkg.slides.map((s) => s.path).filter((path) => !parts.includes(path)));
    return writer.zip();
  } catch (error) {
    throw error instanceof SlidesError ? error : new SlidesError('A bemutató mentése nem sikerült.', { cause: error });
  }
}
