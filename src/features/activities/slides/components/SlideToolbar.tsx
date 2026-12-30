import React, { type ChangeEvent } from 'react';
import { AlignCenter, AlignJustify, AlignLeft, AlignRight, Bold, ImagePlus, Italic, Pencil, Trash2, Type } from 'lucide-react';
import { IconButton, Select } from '../../../../shared/ui/controls';
import { useThrottled } from '../hooks/useThrottled';
import type { TextStyle } from '../lib/ops';
import { DEFAULT_SIZE } from './SlideView';

const SIZES = [8, 10, 12, 14, 16, 18, 20, 24, 28, 32, 36, 40, 44, 48, 54, 60, 72, 96];
const ALIGNS = [
  { align: 'left', label: 'Balra igazítás', Icon: AlignLeft },
  { align: 'center', label: 'Középre igazítás', Icon: AlignCenter },
  { align: 'right', label: 'Jobbra igazítás', Icon: AlignRight },
  { align: 'justify', label: 'Sorkizárt', Icon: AlignJustify }
] as const;

function ColorInput({ value, onChange }: { value: string; onChange: (color: string) => void }) {
  // Dragging in the browser's colour picker fires all the time
  const send = useThrottled(onChange, 200);
  return (
    <label className="relative w-10 h-10 flex-shrink-0 rounded-xl border border-white/10 bg-surface-2/70 flex items-center justify-center cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-glow" title="Szövegszín">
      <span className="w-5 h-5 rounded-full border border-white/30" style={{ backgroundColor: value }} />
      <input type="color" aria-label="Szövegszín" value={value} onChange={(e) => send.call(e.target.value)} className="absolute inset-0 w-full h-full opacity-0 cursor-pointer" />
    </label>
  );
}

interface SlideToolbarProps {
  /** Identifies the selected shape; undefined = nothing is selected. */
  shapeKey: string | undefined;
  /** The formatting of the selected text box; null when the selection cannot hold text. */
  style: TextStyle | null;
  /** Someone else is editing the selected text. */
  textLocked: boolean;
  editing: boolean;
  onStyle: (style: TextStyle) => void;
  onEditText: () => void;
  onAddText: () => void;
  onAddImage: (file: File) => void;
  onDelete: () => void;
}

export default function SlideToolbar({ shapeKey, style, textLocked, editing, onStyle, onEditText, onAddText, onAddImage, onDelete }: SlideToolbarProps) {
  const pickImage = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) onAddImage(file);
  };
  const size = Math.round(style?.size ?? DEFAULT_SIZE);
  const btn = 'flex-shrink-0 disabled:opacity-40 disabled:pointer-events-none';
  const icon = 'w-4 h-4';

  return (
    <div
      role="toolbar"
      aria-label="Dia szerkesztése"
      // A button must not take the focus from the text being edited
      onMouseDown={(e) => { if ((e.target as Element).closest('button')) e.preventDefault(); }}
      className="flex items-center gap-1.5 p-2 rounded-2xl bg-surface-1/55 border border-white/[0.08] backdrop-blur-xl overflow-x-auto scrollbar-none flex-shrink-0"
    >
      <IconButton label="Szövegdoboz hozzáadása" onClick={onAddText} className={btn}><Type className={icon} /></IconButton>
      <label title="Kép hozzáadása" className="relative w-10 h-10 flex-shrink-0 rounded-xl bg-surface-2/70 text-fg-muted border border-white/5 hover:text-fg hover:bg-surface-3 flex items-center justify-center cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-glow">
        <ImagePlus className={icon} />
        <input type="file" accept=".png,.jpg,.jpeg,.gif,.webp" aria-label="Kép hozzáadása" onChange={pickImage} className="sr-only" />
      </label>
      {style && (
        <>
          <span className="w-px h-6 bg-white/10 flex-shrink-0" />
          <IconButton label="Szöveg szerkesztése" active={editing} disabled={textLocked} onClick={onEditText} className={btn}><Pencil className={icon} /></IconButton>
          <IconButton label="Félkövér" active={!!style.bold} disabled={textLocked} onClick={() => onStyle({ bold: !style.bold })} className={btn}><Bold className={icon} /></IconButton>
          <IconButton label="Dőlt" active={!!style.italic} disabled={textLocked} onClick={() => onStyle({ italic: !style.italic })} className={btn}><Italic className={icon} /></IconButton>
          <Select aria-label="Betűméret" disabled={textLocked} value={size} onChange={(e) => onStyle({ size: Number(e.target.value) })} className="!h-10 w-[76px] flex-shrink-0">
            {(SIZES.includes(size) ? SIZES : [...SIZES, size].sort((a, b) => a - b)).map((s) => <option key={s} value={s}>{s}</option>)}
          </Select>
          {!textLocked && <ColorInput key={shapeKey} value={style.color ?? '#000000'} onChange={(color) => onStyle({ color })} />}
          {ALIGNS.map(({ align, label, Icon }) => (
            <IconButton key={align} label={label} active={(style.align ?? 'left') === align} disabled={textLocked} onClick={() => onStyle({ align })} className={btn}><Icon className={icon} /></IconButton>
          ))}
        </>
      )}
      {shapeKey && (
        <IconButton label="Kijelölt elem törlése" disabled={textLocked} onClick={onDelete} className={`${btn} ml-auto hover:!text-danger`}><Trash2 className={icon} /></IconButton>
      )}
    </div>
  );
}
