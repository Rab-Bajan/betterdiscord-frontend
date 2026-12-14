import React, { type ReactNode } from 'react';
import { PenTool, Eraser, Minus, Square, Circle, Palette } from 'lucide-react';
import { IconButton } from '../../../../shared/ui/controls';
import type { WhiteboardTool } from '../lib/strokes';

// Pen colours are stroke data (canvas art), not theme tokens
const PRESET_COLORS = [
  '#000000',
  '#ffffff',
  '#5865F2', // Discord blurple
  '#22c55e', // green
  '#ef4444', // red
  '#eab308', // yellow
  '#f97316', // orange
  '#a855f7', // purple
  '#06b6d4', // cyan
  '#ec4899', // pink
  '#64748b'  // slate
];

const PRESET_SIZES = [
  { label: 'Vékony', size: 3, dot: 4 },
  { label: 'Közepes', size: 8, dot: 7 },
  { label: 'Vastag', size: 18, dot: 10 },
  { label: 'Extra', size: 32, dot: 14 }
];

const TOOLS: ReadonlyArray<{ id: WhiteboardTool; title: string; Icon: typeof PenTool }> = [
  { id: 'brush', title: 'Szabadkézi Ecset', Icon: PenTool },
  { id: 'eraser', title: 'Radír', Icon: Eraser },
  { id: 'line', title: 'Egyenes vonal', Icon: Minus },
  { id: 'rect', title: 'Téglalap', Icon: Square },
  { id: 'circle', title: 'Kör', Icon: Circle }
];

interface WhiteboardToolbarProps {
  tool: WhiteboardTool;
  setTool: (tool: WhiteboardTool) => void;
  color: string;
  setColor: (color: string) => void;
  size: number;
  setSize: (size: number) => void;
  /** Board actions at the end of the rail (download, clear). */
  children?: ReactNode;
}

const Divider = () => <span className="flex-shrink-0 w-px h-6 sm:w-7 sm:h-px bg-white/10 mx-1 sm:mx-0 sm:my-1.5" />;

// Figma 04: vertical glass rail (horizontal on mobile) — tools, swatches, sizes, actions
export default function WhiteboardToolbar({ tool, setTool, color, setColor, size, setSize, children }: WhiteboardToolbarProps) {
  const pickColor = (c: string) => {
    setColor(c);
    if (tool === 'eraser') setTool('brush');
  };

  return (
    <div className="flex sm:flex-col items-center gap-1 p-2 rounded-3xl bg-surface-1/55 border border-white/[0.08] backdrop-blur-xl flex-shrink-0 overflow-x-auto sm:overflow-x-hidden sm:overflow-y-auto scrollbar-none">
      {TOOLS.map(({ id, title, Icon }) => (
        <IconButton
          key={id}
          label={title}
          active={tool === id}
          onClick={() => setTool(id)}
          className={`flex-shrink-0 ${tool === id ? 'shadow-[0_6px_20px_-6px_rgb(var(--accent-blue)/0.6)]' : '!bg-transparent !border-transparent'}`}
        >
          <Icon className="w-4 h-4" />
        </IconButton>
      ))}

      <Divider />

      {/* Színpaletta */}
      <div className="flex sm:grid sm:grid-cols-2 gap-1.5 flex-shrink-0 p-0.5">
        {PRESET_COLORS.map((c) => {
          const selected = color === c && tool !== 'eraser';
          return (
            <button
              key={c}
              type="button"
              onClick={() => pickColor(c)}
              title={c}
              aria-label={`Szín: ${c}`}
              aria-pressed={selected}
              className={`w-6 h-6 rounded-full border border-white/20 transition-transform ${
                selected ? 'ring-2 ring-accent-cyan ring-offset-2 ring-offset-surface-1 scale-110' : 'hover:scale-110'
              }`}
              style={{ backgroundColor: c }}
            />
          );
        })}

        {/* Egyedi színválasztó */}
        <label
          className="relative cursor-pointer flex items-center justify-center w-6 h-6 rounded-full bg-gradient-to-tr from-danger via-accent-blue to-accent-cyan border border-white/20 hover:scale-110 transition-transform"
          title="Egyedi szín választása"
        >
          <input
            type="color"
            value={color}
            onChange={(e) => pickColor(e.target.value)}
            className="opacity-0 absolute inset-0 cursor-pointer w-full h-full"
            aria-label="Egyedi szín választása"
          />
          <Palette className="w-3 h-3 text-on-accent pointer-events-none" />
        </label>
      </div>

      <Divider />

      {/* Vonal vastagság */}
      <div className="flex sm:grid sm:grid-cols-2 gap-0.5 flex-shrink-0">
      {PRESET_SIZES.map((s) => (
        <button
          key={s.size}
          type="button"
          onClick={() => setSize(s.size)}
          title={`${s.label} (${s.size}px)`}
          aria-label={`${s.label} vonal (${s.size}px)`}
          aria-pressed={size === s.size}
          className={`w-7 h-7 flex-shrink-0 rounded-lg flex items-center justify-center transition ${
            size === s.size ? 'bg-surface-3 text-fg' : 'text-fg-muted hover:text-fg hover:bg-surface-2/70'
          }`}
        >
          <span className="rounded-full bg-current" style={{ width: s.dot, height: s.dot }} />
        </button>
      ))}
      </div>

      {children && (
        <>
          <Divider />
          {children}
        </>
      )}
    </div>
  );
}
