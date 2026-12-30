import React, { memo, useEffect, useRef, useState } from 'react';
import { ArrowDown, ArrowUp, Copy, Plus, Trash2 } from 'lucide-react';
import { IconButton } from '../../../../shared/ui/controls';
import type { Slide } from '../lib/model';
import type { DeckState } from '../lib/ops';
import type { Person } from '../lib/protocol';
import SlideView from './SlideView';

interface PreviewProps {
  slide: Slide;
  /** Slide number fields in the slide show it. */
  position: number;
  width: number;
  height: number;
  edits: DeckState['patches'][string] | undefined;
  added: DeckState['added'][string] | undefined;
}

// composeSlides makes every slide anew on each edit; only the edited one has to be drawn again
const Preview = memo(
  ({ slide, width, height }: PreviewProps) => <SlideView slide={slide} width={width} height={height} />,
  (a, b) => a.position === b.position && a.edits === b.edits && a.added === b.added && a.width === b.width && a.height === b.height
);

interface SlideStripProps {
  slides: Slide[];
  state: DeckState;
  width: number;
  height: number;
  index: number;
  people: Person[];
  onSelect: (index: number) => void;
  onAdd: () => void;
  onDuplicate: () => void;
  onDelete: () => void;
  onMove: (slideId: string, to: number) => void;
}

// Bélyegképek (mobilon vízszintes sáv) és a diaműveletek
export default function SlideStrip({ slides, state, width, height, index, people, onSelect, onAdd, onDuplicate, onDelete, onMove }: SlideStripProps) {
  const currentRef = useRef<HTMLButtonElement>(null);
  const [dragged, setDragged] = useState<string | null>(null);
  const currentId = slides[index]?.id;
  useEffect(() => { currentRef.current?.scrollIntoView?.({ block: 'nearest', inline: 'nearest' }); }, [currentId]);

  const action = 'flex-1 min-w-0 !w-auto !h-9 disabled:opacity-40 disabled:pointer-events-none';
  return (
    <div className="flex flex-col gap-2 min-h-0 min-w-0 flex-shrink-0 sm:w-44 lg:w-52 p-2 rounded-3xl bg-surface-1/55 border border-white/[0.08] backdrop-blur-xl">
      <div className="flex justify-between gap-1 flex-shrink-0">
        <IconButton label="Üres dia hozzáadása" onClick={onAdd} className={action}><Plus className="w-4 h-4" /></IconButton>
        <IconButton label="Dia másolása" onClick={onDuplicate} className={action}><Copy className="w-4 h-4" /></IconButton>
        <IconButton label="Dia előrébb" disabled={index <= 0} onClick={() => { if (currentId) onMove(currentId, index - 1); }} className={action}><ArrowUp className="w-4 h-4" /></IconButton>
        <IconButton label="Dia hátrébb" disabled={index >= slides.length - 1} onClick={() => { if (currentId) onMove(currentId, index + 1); }} className={action}><ArrowDown className="w-4 h-4" /></IconButton>
        <IconButton label="Dia törlése" disabled={slides.length <= 1} onClick={onDelete} className={`${action} hover:!text-danger`}><Trash2 className="w-4 h-4" /></IconButton>
      </div>
      <div className="flex sm:flex-col gap-2 min-h-0 overflow-x-auto sm:overflow-x-hidden sm:overflow-y-auto p-1">
        {slides.map((slide, i) => {
          const here = people.filter((p) => p.slideId === slide.id);
          return (
            <button
              key={slide.id}
              ref={i === index ? currentRef : undefined}
              type="button"
              data-slide={slide.id}
              aria-label={`${i + 1}. dia`}
              aria-current={i === index || undefined}
              draggable
              onDragStart={(e) => { e.dataTransfer.effectAllowed = 'move'; setDragged(slide.id); }}
              onDragEnd={() => setDragged(null)}
              onDragOver={(e) => { if (dragged !== null) e.preventDefault(); }}
              onDrop={(e) => {
                e.preventDefault();
                if (dragged !== null && dragged !== slide.id) onMove(dragged, i);
                setDragged(null);
              }}
              onClick={() => onSelect(i)}
              className={`relative flex-shrink-0 w-28 sm:w-full rounded-lg overflow-hidden ring-2 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow ${
                i === index ? 'ring-accent-blue' : 'ring-white/10 hover:ring-accent-blue/50'
              } ${dragged === slide.id ? 'opacity-50' : ''}`}
              style={{ contentVisibility: 'auto', containIntrinsicSize: '180px 100px' }}
            >
              <Preview slide={slide} position={i} width={width} height={height} edits={state.patches[slide.id]} added={state.added[slide.id]} />
              <span className="absolute left-1 bottom-1 px-1.5 rounded bg-void/80 text-fg text-[10px] font-bold">{i + 1}</span>
              {here.length > 0 && (
                <span title={here.map((p) => p.name).join(', ')} className="absolute right-1 bottom-1 max-w-[70%] truncate px-1.5 rounded bg-accent-cyan text-on-accent text-[10px] font-bold">
                  {here.length === 1 ? here[0]!.name : `${here.length} fő`}
                </span>
              )}
            </button>
          );
        })}
      </div>
    </div>
  );
}
