/** Text: inherited styles, bullets, and matching edited text to the original paragraphs. */
import type { Paragraph, Run } from '../model';
import type { TextStyle } from '../ops';
import { plainColor, readColor, toHex } from './color';
import { placeholder, type Context, type Link } from './shapes';
import { all, attr, flag, kid, kids, num } from './xml';

/** How a paragraph is marked; kept beside `bullet`, which depends on the neighbours and on being empty. */
interface Mark {
  char?: string;
  /** An autonumber type, e.g. `arabicPeriod`. */
  auto?: string;
  start?: number;
}
export type Para = Paragraph & { mark?: Mark };
/** `slideNumber`: a field that follows the slide's place in the deck. */
export type SourceRun = Run & { slideNumber?: true; link?: true };

type Style = Omit<Run, 'text'> & { align?: NonNullable<TextStyle['align']>; mark?: Mark };

const ALIGN: Record<string, NonNullable<TextStyle['align']>> = {
  l: 'left', ctr: 'center', r: 'right', just: 'justify', justLow: 'justify', dist: 'justify', thaiDist: 'justify'
};

/** Symbol-font bullets as Unicode; those fonts are not there in a browser. */
const SYMBOLS: Record<string, string> = {
  '§': '▪', 'ü': '✓', 'Ø': '➢', q: '❑', v: '❖', l: '●', n: '■', o: '□', u: '◆', 'à': '→', '·': '•', '¨': '□', 'û': '✗', 'Ÿ': '•', '®': '→'
};

function bulletChar(char: string, font: string | undefined): string {
  if (!/wingdings|symbol|webdings/i.test(font ?? '')) return char;
  const code = char.charCodeAt(0);
  const plain = code >= 0xf000 && code <= 0xf0ff ? String.fromCharCode(code - 0xf000) : char;
  return SYMBOLS[plain] ?? '•';
}

function applyRun(style: Style, pr: Element | undefined, ctx: Context): Style {
  if (!pr) return style;
  const next = { ...style };
  const bold = flag(pr, 'b'), italic = flag(pr, 'i'), u = attr(pr, 'u'), size = num(pr, 'sz');
  if (bold !== undefined) next.bold = bold;
  if (italic !== undefined) next.italic = italic;
  if (u !== undefined) next.underline = u !== 'none';
  if (size !== undefined) next.size = size / 100;
  const color = plainColor(pr, ctx.colors);
  if (color) next.color = toHex(color);
  const face = attr(kid(pr, 'latin'), 'typeface');
  if (face) next.font = face.startsWith('+mj') ? ctx.theme.major : face.startsWith('+mn') ? ctx.theme.minor : face;
  const link = kid(pr, 'hlinkClick');
  if (link) {
    next.underline = true;
    // Newer files can say "keep the text's own colour".
    if (!all(link, 'hlinkClr').some((c) => attr(c, 'val') === 'tx')) {
      next.color = `#${/^[0-9a-f]{6}$/i.test(ctx.colors.scheme.hlink ?? '') ? ctx.colors.scheme.hlink!.toLowerCase() : '0000ff'}`;
    }
  }
  return next;
}

function applyParagraph(style: Style, pr: Element | undefined, ctx: Context): Style {
  if (!pr) return style;
  const next = applyRun(style, kid(pr, 'defRPr'), ctx);
  const align = ALIGN[attr(pr, 'algn') ?? ''];
  const char = kid(pr, 'buChar'), auto = kid(pr, 'buAutoNum');
  const mark: Mark | undefined = kid(pr, 'buNone') ? {}
    : char ? { char: bulletChar(attr(char, 'char') || '•', attr(kid(pr, 'buFont'), 'typeface')) }
    : auto ? { auto: attr(auto, 'type') ?? 'arabicPeriod', start: num(auto, 'startAt') ?? 1 }
    : kid(pr, 'buBlip') ? { char: '•' } : undefined;
  return { ...next, ...(align && { align }), ...(mark && { mark }) };
}

/** Resolves the text style of each outline level for one shape. */
export function levelStyles(ctx: Context, chain: Link[]): (level: number) => Style {
  const ph = placeholder(chain[0]!.el)?.type;
  const styles = kid(ctx.master?.root, 'txStyles');
  const presentation = ctx.pkg.xml(ctx.pkg.presentationPath).documentElement;
  const lists = [
    kid(styles, 'otherStyle'),
    kid(presentation, 'defaultTextStyle'),
    ph === undefined || ['dt', 'ftr', 'sldNum'].includes(ph) ? undefined
      : kid(styles, ph === 'title' || ph === 'ctrTitle' ? 'titleStyle' : 'bodyStyle')
  ];
  const own = [...chain].reverse().map((l) => kid(l.el, 'txBody', 'lstStyle'));
  const fontRef = kid(chain[0]!.el, 'style', 'fontRef');
  const cache = new Map<number, Style>();

  return (level) => {
    let style = cache.get(level);
    if (!style) {
      const add = (list: Element | undefined) => {
        style = applyParagraph(applyParagraph(style!, kid(list, 'defPPr'), ctx), kid(list, `lvl${level + 1}pPr`), ctx);
      };
      const tx1 = ctx.colors.scheme[ctx.colors.map.tx1 ?? 'dk1'];
      style = { size: 18, font: ctx.theme.minor, color: /^[0-9a-f]{6}$/i.test(tx1 ?? '') ? `#${tx1!.toLowerCase()}` : '#000000' };
      lists.forEach(add);
      const color = readColor(fontRef, ctx.colors);
      if (color) style.color = toHex(color);
      if (attr(fontRef, 'idx') === 'major') style.font = ctx.theme.major;
      own.forEach(add);
      cache.set(level, style);
    }
    return style;
  };
}

const RUN_TAGS = ['r', 'br', 'fld'];
/** Stands for an equation or other inline object in the text, so that it can be moved and deleted like a character. */
export const OBJECT = '\ufffc';
export const isObject = (el: Element): boolean => !RUN_TAGS.includes(el.localName);
/** Everything inline: runs, breaks, fields and objects. */
export const runElements = (p: Element): Element[] => kids(p).filter((el) => el.localName !== 'pPr' && el.localName !== 'endParaRPr');

export const isLink = (run: Element): boolean => !!kid(run, 'rPr', 'hlinkClick');

/** The text of a run as the editor sees it. */
export const runText = (el: Element, ctx: Context): string =>
  isObject(el) ? OBJECT
    : el.localName === 'br' ? '\n'
    : attr(el, 'type') === 'slidenum' ? String(ctx.number)
    : (kid(el, 't')?.textContent ?? '').replace(/[\r\n]+/g, ' ');

export const paragraphText = (p: Element, ctx: Context): string => runElements(p).map((r) => runText(r, ctx)).join('');

export function readParagraphs(body: Element | undefined, ctx: Context, chain: Link[]): Para[] {
  const styleOf = levelStyles(ctx, chain);
  const scale = (num(kid(body, 'bodyPr', 'normAutofit'), 'fontScale') ?? 100000) / 100000;
  const run = (text: string, { align: _a, mark: _m, ...style }: Style): Run =>
    ({ text, ...style, ...(style.size && { size: +(style.size * scale).toFixed(1) }) });

  const list = kids(body, 'p').map((p): Para => {
    const pPr = kid(p, 'pPr');
    const level = Math.max(0, Math.min(8, Math.trunc(num(pPr, 'lvl') ?? 0)));
    const base = applyParagraph(styleOf(level), pPr, ctx);
    const runs = runElements(p).map((r): SourceRun => ({
      ...run(runText(r, ctx), applyRun(base, kid(r, 'rPr'), ctx)),
      ...(attr(r, 'type') === 'slidenum' && { slideNumber: true }),
      ...(isLink(r) && { link: true })
    }));
    return {
      runs: runs.length ? runs : [run('', applyRun(base, kid(p, 'endParaRPr'), ctx))],
      ...(base.align && { align: base.align }),
      ...(level && { level }),
      ...(base.mark && { mark: base.mark })
    };
  });
  return drawBullets(list.length ? list : [{ runs: [run('', styleOf(0))] }]);
}

function autoNumber(type: string, n: number): string {
  const letters = (v: number): string => String.fromCharCode(97 + ((v - 1) % 26)).repeat(Math.min(10, Math.ceil(v / 26)));
  const roman = (v: number): string => {
    let out = '';
    const table: [number, string][] = [[1000, 'm'], [900, 'cm'], [500, 'd'], [400, 'cd'], [100, 'c'], [90, 'xc'], [50, 'l'], [40, 'xl'], [10, 'x'], [9, 'ix'], [5, 'v'], [4, 'iv'], [1, 'i']];
    for (const [value, sign] of table) for (; v >= value; v -= value) out += sign;
    return out;
  };
  const safe = Math.max(1, Math.min(32767, n));
  const base = type.startsWith('alpha') ? letters(safe) : type.startsWith('roman') ? roman(safe) : String(safe);
  const text = /^(alpha|roman)Uc/.test(type) ? base.toUpperCase() : base;
  return type.endsWith('ParenBoth') ? `(${text})` : type.endsWith('ParenR') ? `${text})` : type.endsWith('Period') ? `${text}.` : text;
}

export const plainText = (p: Paragraph): string => p.runs.map((r) => r.text).join('');

/** Sets every `bullet` from its `mark`: empty paragraphs show none, numbers run on per level. */
export function drawBullets(list: Para[]): Para[] {
  const counters: ({ type: string; start: number; n: number } | undefined)[] = [];
  return list.map(({ bullet: _old, ...p }) => {
    const level = p.level ?? 0;
    if (!plainText(p)) return p;
    counters.length = level + 1;
    const { auto, char, start = 1 } = p.mark ?? {};
    if (!auto) {
      counters[level] = undefined;
      return char ? { ...p, bullet: char } : p;
    }
    const last = counters[level];
    const n = last && last.type === auto && last.start === start ? last.n + 1 : start;
    counters[level] = { type: auto, start, n };
    return { ...p, bullet: autoNumber(auto, n) };
  });
}

export interface Aligned {
  text: string;
  /** The original paragraph it keeps (`same`) or takes its formatting from. */
  from: number;
  same: boolean;
  /** Lines were added or removed around it, so it may be a new paragraph and not an edit of `from`. */
  loose?: boolean;
}

/**
 * Matches edited text to the original paragraphs. The editor may hand back a soft break ("\n" inside a
 * paragraph) as two lines, so everything is compared line by line and put together again.
 */
export function alignText(original: readonly string[], edited: readonly string[]): Aligned[] {
  const next = (edited.length ? edited : ['']).flatMap((t) => t.split(/\r\n|\r|\n/));
  const sizes = original.map((t) => t.split('\n').length);
  const keep = (i: number, at: number): boolean => next.slice(at, at + sizes[i]!).join('\n') === original[i];

  let i0 = 0, j0 = 0;
  while (i0 < original.length && j0 + sizes[i0]! <= next.length && keep(i0, j0)) j0 += sizes[i0++]!;
  let i1 = original.length, j1 = next.length;
  while (i1 > i0 && j1 - sizes[i1 - 1]! >= j0 && keep(i1 - 1, j1 - sizes[i1 - 1]!)) j1 -= sizes[--i1]!;

  const same = (i: number): Aligned => ({ text: original[i]!, from: i, same: true });
  const lines = next.slice(j0, j1);
  const owners = original.slice(i0, i1).flatMap((_, k) => Array<number>(sizes[i0 + k]!).fill(i0 + k));
  const middle: Aligned[] = [];
  if (lines.length === owners.length) {
    for (let i = i0, at = 0; i < i1; at += sizes[i++]!) {
      const text = lines.slice(at, at + sizes[i]!).join('\n');
      middle.push({ text, from: i, same: text === original[i] });
    }
  } else {
    lines.forEach((text, k) => middle.push({ text, from: owners[Math.min(k, owners.length - 1)] ?? Math.max(0, i0 - 1), same: false, loose: true }));
  }
  return [...original.slice(0, i0).map((_, i) => same(i)), ...middle, ...original.slice(i1).map((_, k) => same(i1 + k))];
}

export interface Piece {
  text: string;
  /** The original run whose look it has. */
  from: number;
}

/**
 * Splits a paragraph's new text over its original runs: the unchanged start and end keep theirs, and the
 * text between looks like what it replaced or follows. Screen and export both use this, so they agree.
 */
export function editRuns(runs: readonly { text: string; link?: boolean }[], next: string, loose = false): Piece[] {
  const old = runs.map((r) => r.text).join('');
  const most = Math.min(old.length, next.length);
  // Never cut a surrogate pair (an emoji) in two.
  const cuts = (text: string, at: number) => /[\ud800-\udbff]/.test(text[at - 1] ?? '') && /[\udc00-\udfff]/.test(text[at] ?? '');
  let head = 0;
  while (head < most && old[head] === next[head]) head++;
  if (cuts(old, head) || cuts(next, head)) head--;
  let tail = 0;
  while (tail < most - head && old[old.length - 1 - tail] === next[next.length - 1 - tail]) tail++;
  if (cuts(old, old.length - tail) || cuts(next, next.length - tail)) tail--;
  // Too little in common with a paragraph it may not come from: that is chance.
  if (loose && (head + tail) * 2 < next.length) head = tail = 0;

  let at = 0;
  const spans = runs.map((r, from) => ({ from, start: at, end: (at += r.text.length) }));
  const from = head, to = old.length - tail;
  // Replaced runs, or for a pure insertion the ones it touches; a link, line break or object only when there is nothing else.
  const near = spans.filter((s) => (to > from ? s.start < to && s.end > from : s.start <= from && s.end >= from));
  const rank = ({ from: i }: { from: number }) => (runs[i]!.text === OBJECT ? 3 : runs[i]!.link ? 2 : runs[i]!.text === '\n' ? 1 : 0);
  const look = (near.length ? near : spans).reduce<{ from: number } | undefined>((best, s) => (best && rank(best) <= rank(s) ? best : s), undefined)?.from ?? 0;

  const pieces: Piece[] = [];
  const add = (text: string, source: number) => {
    const last = pieces.at(-1);
    if (!text) return;
    if (last?.from === source && runs[source]?.text !== OBJECT) last.text += text;
    else pieces.push({ text, from: source });
  };
  for (const s of spans) add(old.slice(s.start, Math.min(s.end, from)), s.from);
  add(next.slice(head, next.length - tail), look);
  for (const s of spans) add(old.slice(Math.max(s.start, to), Math.max(s.end, to)), s.from);
  return pieces.length ? pieces : [{ text: '', from: look }];
}
