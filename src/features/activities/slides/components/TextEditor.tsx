import React, { useState, type CSSProperties } from 'react';
import { useThrottled } from '../hooks/useThrottled';
import type { Shape } from '../lib/model';
import { TEXT_PADDING, runStyle } from './SlideView';

/** Limits of the server. */
export const MAX_LINES = 500;
export const MAX_CHARS = 20_000;
const SEND_MS = 300;

interface TextEditorProps {
  shape: Shape;
  style: CSSProperties;
  /** One entry per paragraph; called while typing. */
  onText: (lines: string[]) => void;
  /** Text over the server's limits was left out. */
  onCut: () => void;
  onDone: (escaped: boolean) => void;
}

// Szövegdoboz szerkesztése a dián; gépelés közben is küld, kilépéskor a maradékot
export default function TextEditor({ shape, style, onText, onCut, onDone }: TextEditorProps) {
  const paragraphs = shape.paragraphs ?? [];
  const [text, setText] = useState(() => paragraphs.map((p) => p.runs.map((r) => r.text).join('')).join('\n'));
  const send = useThrottled(onText, SEND_MS);
  // The text goes out while the lock is still held
  const finish = (escaped: boolean) => { send.flush(); onDone(escaped); };

  return (
    <textarea
      autoFocus
      aria-label="Szövegdoboz szövege"
      placeholder="Írj ide..."
      value={text}
      onChange={(e) => {
        const lines = e.target.value.slice(0, MAX_CHARS).split('\n').slice(0, MAX_LINES);
        const kept = lines.join('\n');
        setText(kept);
        if (kept !== e.target.value) onCut();
        send.call(lines);
      }}
      onBlur={() => finish(false)}
      onKeyDown={(e) => {
        e.stopPropagation();
        if (e.key === 'Escape') finish(true);
      }}
      className="resize-none outline outline-2 outline-accent-blue bg-transparent overflow-auto select-text"
      style={{
        ...runStyle(paragraphs.flatMap((p) => p.runs)[0]),
        ...style,
        textAlign: paragraphs[0]?.align ?? 'left',
        lineHeight: 1.2,
        padding: TEXT_PADDING
      }}
    />
  );
}
