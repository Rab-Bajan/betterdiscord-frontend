import React, { type CSSProperties, type ReactNode } from 'react';
import type { Paragraph, Run, Shape, Slide } from '../lib/model';

const EMU_PER_PT = 12700;

/** A length in points of the slide, scaled with the drawn slide (`--pt` is set by SlideView). */
export const pt = (n: number): string => `calc(var(--pt) * ${n})`;

/** Places a shape's box on the slide. */
export const boxStyle = (s: Pick<Shape, 'x' | 'y' | 'w' | 'h' | 'rotation'>, width: number, height: number): CSSProperties => ({
  position: 'absolute',
  left: `${(s.x / width) * 100}%`,
  top: `${(s.y / height) * 100}%`,
  width: `${(s.w / width) * 100}%`,
  height: `${(s.h / height) * 100}%`,
  transform: s.rotation ? `rotate(${s.rotation}deg)` : undefined
});

const ANCHOR = { top: 'flex-start', middle: 'center', bottom: 'flex-end' } as const;
export const DEFAULT_SIZE = 18;
/** PowerPoint's default text insets. */
export const TEXT_PADDING = `${pt(3.6)} ${pt(7.2)}`;

export const runStyle = (run: Run | undefined): CSSProperties => ({
  fontSize: pt(run?.size ?? DEFAULT_SIZE),
  fontWeight: run?.bold ? 700 : 400,
  fontStyle: run?.italic ? 'italic' : 'normal',
  textDecoration: run?.underline ? 'underline' : undefined,
  color: run?.color ?? '#000000',
  fontFamily: `${run?.font ? `${JSON.stringify(run.font)}, ` : ''}Calibri, Carlito, Arial, sans-serif`
});

const BULLET_WIDTH = 18;

function ParagraphView({ paragraph: { runs, align, bullet, level = 0 } }: { paragraph: Paragraph }) {
  return (
    <div style={{ textAlign: align ?? 'left', paddingLeft: pt(level * 27 + (bullet ? BULLET_WIDTH : 0)), lineHeight: 1.2 }}>
      {bullet && <span style={{ ...runStyle(runs[0]), display: 'inline-block', width: pt(BULLET_WIDTH), marginLeft: pt(-BULLET_WIDTH) }}>{bullet}</span>}
      {/* A zero-width space keeps the height of an empty line */}
      {(runs.length > 0 ? runs : [{ text: '' }]).map((run, i) => <span key={i} style={runStyle(run)}>{run.text || '\u200b'}</span>)}
    </div>
  );
}

function ShapeView({ shape, width, height }: { shape: Shape; width: number; height: number }) {
  const style: CSSProperties = {
    ...boxStyle(shape, width, height),
    background: shape.fill,
    // A line is a box without height or width: one border draws it
    [shape.h === 0 ? 'borderTop' : shape.w === 0 ? 'borderLeft' : 'border']: shape.line ? `${pt(1)} solid ${shape.line}` : undefined,
    borderRadius: shape.geometry === 'ellipse' ? '50%'
      : shape.geometry === 'roundRect' ? pt(Math.min(shape.w, shape.h) / EMU_PER_PT / 6) : undefined
  };
  if (shape.kind === 'unsupported') {
    return (
      <div style={{ ...style, border: `${pt(1)} dashed #94a3b8`, background: 'rgb(148 163 184 / 0.15)', color: '#64748b', fontSize: pt(14) }} className="flex items-center justify-center text-center overflow-hidden">
        {shape.label ?? 'Nem megjeleníthető tartalom'}
      </div>
    );
  }
  if (shape.kind === 'table') {
    return (
      <div style={style}>
        <table className="w-full h-full table-fixed" style={{ borderCollapse: 'collapse', fontSize: pt(12), color: '#000000' }}>
          <tbody>
            {shape.rows?.map((row, r) => (
              <tr key={r}>
                {row.map((cell, c) => (
                  <td key={c} className="align-top whitespace-pre-wrap break-words" style={{ border: `${pt(0.75)} solid #94a3b8`, padding: TEXT_PADDING }}>{cell}</td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    );
  }
  return (
    <div style={style}>
      {shape.imageUrl && (
        <img src={shape.imageUrl} alt="" draggable={false} className="absolute inset-0 w-full h-full max-w-none" style={{ borderRadius: 'inherit', objectFit: shape.kind === 'image' ? 'fill' : 'cover' }} />
      )}
      {shape.paragraphs && (
        <div className="relative w-full h-full flex flex-col whitespace-pre-wrap break-words" style={{ padding: TEXT_PADDING, justifyContent: ANCHOR[shape.anchor ?? 'top'] }}>
          {shape.paragraphs.map((p, i) => <ParagraphView key={i} paragraph={p} />)}
        </div>
      )}
    </div>
  );
}

interface SlideViewProps {
  slide: Slide;
  /** The deck's slide size in EMU. */
  width: number;
  height: number;
  /** Drawn above the shapes, in the slide's coordinate system. */
  children?: ReactNode;
}

// Egy dia kirajzolása a szülő szélességére méretezve. A szöveg idegen fájlból jön: csak React
// szövegcsomópontként kerül a DOM-ba.
export default function SlideView({ slide, width, height, children }: SlideViewProps) {
  const scale = { '--pt': `calc(100cqw / ${width / EMU_PER_PT})`, background: slide.background ?? '#ffffff' } as CSSProperties;
  return (
    <div className="relative w-full overflow-hidden text-left font-normal" style={{ aspectRatio: `${width} / ${height}`, containerType: 'inline-size' }}>
      <div className="absolute inset-0" style={scale}>
        {slide.backgroundImageUrl && <img src={slide.backgroundImageUrl} alt="" draggable={false} className="absolute inset-0 w-full h-full max-w-none object-cover" />}
        {slide.shapes.map((shape) => <ShapeView key={shape.id} shape={shape} width={width} height={height} />)}
        {children}
      </div>
    </div>
  );
}
