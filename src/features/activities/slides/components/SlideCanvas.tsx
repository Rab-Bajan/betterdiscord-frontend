import React, { useRef, useState, type PointerEvent } from 'react';
import { resizeBox, type Box, type Edges } from '../lib/geometry';
import type { Shape, Slide } from '../lib/model';
import type { ShapePatch } from '../lib/ops';
import type { Lock } from '../lib/protocol';
import SlideView, { boxStyle } from './SlideView';
import TextEditor from './TextEditor';

const HANDLES: ReadonlyArray<Edges & { cursor: string }> = [
  { dx: -1, dy: -1, cursor: 'nwse-resize' }, { dx: 0, dy: -1, cursor: 'ns-resize' }, { dx: 1, dy: -1, cursor: 'nesw-resize' },
  { dx: -1, dy: 0, cursor: 'ew-resize' }, { dx: 1, dy: 0, cursor: 'ew-resize' },
  { dx: -1, dy: 1, cursor: 'nesw-resize' }, { dx: 0, dy: 1, cursor: 'ns-resize' }, { dx: 1, dy: 1, cursor: 'nwse-resize' }
];
/** A press that moves less than this is a click. */
const DRAG_PX = 3;
const KIND_LABEL = { text: 'Szövegdoboz', image: 'Kép', table: 'Táblázat', unsupported: 'Objektum' } as const;

const textOf = (s: Shape) => s.paragraphs?.map((p) => p.runs.map((r) => r.text).join('')).join(' ').trim() ?? '';

interface Gesture {
  shape: Shape;
  /** null = moving the whole box. */
  edges: Edges | null;
  startX: number;
  startY: number;
  /** EMU per CSS pixel. */
  scale: number;
  box: Box | null;
}

interface SlideCanvasProps {
  slide: Slide;
  width: number;
  height: number;
  selectedId: string | undefined;
  editingId: string | undefined;
  /** Text boxes the others are editing. */
  otherLocks: Lock[];
  onSelect: (shapeId: string | null) => void;
  onPatch: (shapeId: string, patch: ShapePatch) => void;
  onEdit: (shape: Shape) => void;
  onTextCut: () => void;
  onEditDone: (escaped: boolean) => void;
}

// A szerkeszthető dia: kijelölés, húzás, átméretezés, szövegszerkesztés
export default function SlideCanvas({ slide, width, height, selectedId, editingId, otherLocks, onSelect, onPatch, onEdit, onTextCut, onEditDone }: SlideCanvasProps) {
  const layerRef = useRef<HTMLDivElement>(null);
  const gestureRef = useRef<Gesture | null>(null);
  const [draft, setDraft] = useState<{ id: string; box: Box } | null>(null);

  const begin = (e: PointerEvent, shape: Shape, edges: Edges | null) => {
    if (e.button !== 0) return;
    e.stopPropagation();
    onSelect(shape.id);
    const rect = layerRef.current?.getBoundingClientRect();
    if (!rect?.width) return;
    e.currentTarget.setPointerCapture(e.pointerId);
    gestureRef.current = { shape, edges, startX: e.clientX, startY: e.clientY, scale: width / rect.width, box: null };
  };

  const move = (e: PointerEvent) => {
    const g = gestureRef.current;
    if (!g) return;
    const px = e.clientX - g.startX;
    const py = e.clientY - g.startY;
    if (!g.box && Math.hypot(px, py) < DRAG_PX) return;
    const { shape } = g;
    g.box = g.edges
      ? resizeBox(shape, g.edges, px * g.scale, py * g.scale, shape.rotation, shape.kind === 'image')
      : { x: Math.round(shape.x + px * g.scale), y: Math.round(shape.y + py * g.scale), w: shape.w, h: shape.h };
    setDraft({ id: shape.id, box: g.box });
  };

  const end = (commit: boolean) => {
    const g = gestureRef.current;
    gestureRef.current = null;
    setDraft(null);
    if (!commit || !g?.box) return;
    const { x, y, w, h } = g.box;
    onPatch(g.shape.id, g.edges ? { x, y, w, h } : { x, y });
  };

  const shown: Slide = {
    ...slide,
    shapes: slide.shapes.map((s) => {
      const placed = draft?.id === s.id ? { ...s, ...draft.box } : s;
      return s.id === editingId ? { ...placed, paragraphs: [] } : placed;
    })
  };

  return (
    <SlideView slide={shown} width={width} height={height}>
      <div
        ref={layerRef}
        className="absolute inset-0 touch-none"
        onPointerDown={() => onSelect(null)}
        onPointerMove={move}
        onPointerUp={() => end(true)}
        onPointerCancel={() => end(false)}
      >
        {shown.shapes.map((drawn, i) => {
          const shape = slide.shapes[i]!;
          if (shape.locked) return null;
          const style = boxStyle(drawn, width, height);
          if (shape.id === editingId) {
            return (
              <div key={shape.id} onPointerDown={(e) => e.stopPropagation()}>
                <TextEditor shape={shape} style={style} onText={(text) => onPatch(shape.id, { text })} onCut={onTextCut} onDone={onEditDone} />
              </div>
            );
          }
          const selected = shape.id === selectedId;
          const lock = otherLocks.find((l) => l.shapeId === shape.id);
          const text = textOf(shape);
          return (
            <div
              key={shape.id}
              data-shape={shape.id}
              role="button"
              tabIndex={0}
              aria-pressed={selected}
              aria-label={`${KIND_LABEL[shape.kind]}${text ? `: ${text.slice(0, 60)}` : ''}`}
              onFocus={() => onSelect(shape.id)}
              onPointerDown={(e) => begin(e, shape, null)}
              onDoubleClick={() => onEdit(shape)}
              onKeyDown={(e) => {
                if (e.key !== 'Enter') return;
                e.preventDefault();
                onEdit(shape);
              }}
              className={`cursor-move before:absolute before:-inset-1 before:content-[''] ${
                selected ? 'outline outline-2 outline-accent-blue'
                  : lock ? 'outline outline-2 outline-warn'
                    : shape.paragraphs && !text && !shape.fill && !shape.line ? 'outline-dashed outline-1 outline-slate-400/60 hover:outline-accent-blue'
                      : 'outline-1 hover:outline outline-accent-blue/60'
              }`}
              style={style}
            >
              {lock && (
                <span className="absolute left-0 bottom-full px-1.5 py-0.5 rounded-t-md bg-warn text-on-accent text-[10px] font-bold whitespace-nowrap">{lock.name} szerkeszti</span>
              )}
              {selected && HANDLES.map((h) => (
                <span
                  key={`${h.dx},${h.dy}`}
                  data-handle={`${h.dx},${h.dy}`}
                  onPointerDown={(e) => begin(e, shape, h)}
                  className="absolute w-6 h-6 -m-3 flex items-center justify-center"
                  style={{ left: `${(h.dx + 1) * 50}%`, top: `${(h.dy + 1) * 50}%`, cursor: h.cursor }}
                >
                  <span className="w-2.5 h-2.5 rounded-sm bg-white border-2 border-accent-blue" />
                </span>
              ))}
            </div>
          );
        })}
      </div>
    </SlideView>
  );
}
