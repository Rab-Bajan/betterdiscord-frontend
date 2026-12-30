/** The deck as it looks with the shared edits on it. Pure. */
import type { Deck, Paragraph, Run, Shape, Slide } from '../model';
import type { AddedShape, DeckState, ShapePatch, TextStyle } from '../ops';
import { alignText, drawBullets, editRuns, plainText, type Para, type SourceRun } from './text';

/** `text` is the slide's plain text look, for added text boxes; parse puts it on every slide. */
export type SlideWithText = Slide & { text?: Omit<Run, 'text'> };

/** Geometry of an added shape; missing values fall back to a box in the middle. */
export function addedBox(patch: ShapePatch | undefined, width: number, height: number) {
  const w = Math.max(0, Math.round(patch?.w ?? width / 3)), h = Math.max(0, Math.round(patch?.h ?? height / 6));
  return { x: Math.round(patch?.x ?? (width - w) / 2), y: Math.round(patch?.y ?? (height - h) / 2), w, h };
}

function editParagraphs(paragraphs: Para[], text: string[] | undefined, style: TextStyle | undefined): Paragraph[] {
  let list = paragraphs;
  if (text) {
    list = drawBullets(alignText(list.map(plainText), text).map(({ text: line, from, same, loose }) => {
      const base = list[from]!;
      if (same) return base;
      return {
        ...base,
        runs: editRuns(base.runs, line, loose).map((piece): Run => {
          const whole: SourceRun = base.runs[piece.from]!;
          if (piece.text === whole.text) return whole;
          const { slideNumber: _n, ...run } = whole;
          return { ...run, text: piece.text };
        })
      };
    }));
  }
  if (style) {
    const { align, ...font } = style;
    list = list.map((p) => ({ ...p, ...(align && { align }), runs: p.runs.map((r) => ({ ...r, ...font })) }));
  }
  return list;
}

function patchShape(shape: Shape, patch: ShapePatch | undefined): Shape {
  if (!patch) return shape;
  const { x = shape.x, y = shape.y, w = shape.w, h = shape.h, text, style } = patch;
  return {
    ...shape, x, y, w: Math.max(0, w), h: Math.max(0, h),
    ...(shape.paragraphs && { paragraphs: editParagraphs(shape.paragraphs, text, style) })
  };
}

function addedShape(added: AddedShape, patch: ShapePatch | undefined, deck: Deck, look: Omit<Run, 'text'>): Shape {
  const box = addedBox(patch, deck.width, deck.height);
  if (added.kind === 'image') return { id: added.id, kind: 'image', ...box, ...(added.src && { imageUrl: added.src }) };
  return {
    id: added.id, kind: 'text', ...box, geometry: 'rect', anchor: 'top',
    paragraphs: editParagraphs([{ runs: [{ ...look, text: '' }] }], patch?.text ?? [''], patch?.style)
  };
}

/** Slide number fields show the slide's current place. */
function renumber(shape: Shape, position: string): Shape {
  const stale = (r: SourceRun) => r.slideNumber && r.text !== position;
  if (!shape.paragraphs?.some((p) => p.runs.some(stale))) return shape;
  return { ...shape, paragraphs: shape.paragraphs.map((p) => ({ ...p, runs: p.runs.map((r) => (stale(r) ? { ...r, text: position } : r)) })) };
}

export function composeSlides(deck: Deck, state: DeckState): Slide[] {
  const originals = new Map(deck.slides.map((s) => [s.id, s]));
  return state.slides.map(({ id, source }, i) => {
    const base: SlideWithText = (source === null ? undefined : originals.get(source)) ?? { id, ...deck.blank };
    const patches = state.patches[id];
    const added = state.added[id];
    const alive = (s: { id: string }) => !patches?.[s.id]?.deleted;
    const shapes = [
      ...base.shapes.filter((s) => s.locked || alive(s)).map((s) => (s.locked ? s : patchShape(s, patches?.[s.id]))),
      ...(added ?? []).filter(alive).map((s) => addedShape(s, patches?.[s.id], deck, base.text ?? { size: 18 }))
    ].map((s) => renumber(s, String(i + 1)));
    // An untouched slide stays the same object, so the UI can skip drawing it again.
    const same = base.id === id && shapes.length === base.shapes.length && shapes.every((s, k) => s === base.shapes[k]);
    return same ? base : { ...base, id, shapes };
  });
}
