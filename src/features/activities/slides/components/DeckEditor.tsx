import React, { useEffect, useMemo, useState, useSyncExternalStore } from 'react';
import { ChevronLeft, ChevronRight, Download, Presentation } from 'lucide-react';
import type { SocketLike } from '../../../../shared/services/socket/SocketLike';
import type { PresenceUser } from '../../../../shared/types';
import Avatar from '../../../../shared/ui/Avatar';
import { Button, IconButton } from '../../../../shared/ui/controls';
import ActivityHeader from '../../ActivityHeader';
import { usePptx } from '../hooks/usePptx';
import { DeckSession } from '../lib/DeckSession';
import { errorText, imageSize, loadBytes, saveFile, uploadFile } from '../lib/files';
import type { Shape } from '../lib/model';
import type { Op, ShapePatch, TextStyle } from '../lib/ops';
import { composeSlides, exportPptx } from '../lib/pptx';
import { IMAGE_URL, newId } from '../lib/protocol';
import SlideCanvas from './SlideCanvas';
import SlideStrip from './SlideStrip';
import SlideToolbar from './SlideToolbar';
import { MAX_CHARS, MAX_LINES } from './TextEditor';

const NOTICE_MS = 5000;
const REFUSED = 'Ezt most nem lehet: a dia megváltozott, vagy elérted a korlátot.';
const TEXT_CUT = `Egy szövegdobozba legfeljebb ${MAX_LINES} sor és ${MAX_CHARS} karakter fér, a többi kimaradt.`;

interface DeckEditorProps {
  channelId: string;
  deckId: string;
  socket: SocketLike;
  participants: PresenceUser[];
  onBack: () => void;
}

export default function DeckEditor({ channelId, deckId, socket, participants, onBack }: DeckEditorProps) {
  const [session] = useState(() => new DeckSession(socket, channelId, deckId));
  useEffect(() => {
    session.start();
    return () => session.stop();
  }, [session]);
  const snap = useSyncExternalStore(session.subscribe, session.getSnapshot);
  const { state, held } = snap;
  const { file, error: fileError } = usePptx(snap.deck?.fileUrl);
  const slides = useMemo(() => (file && state ? composeSlides(file.deck, state) : []), [file, state]);

  // Aktuális dia: az azonosítóját követjük; ha törlik, a helyére lépő dia marad kint
  const [at, setAt] = useState<{ id: string | null; index: number }>({ id: null, index: 0 });
  const found = slides.findIndex((s) => s.id === at.id);
  const index = found >= 0 ? found : Math.max(0, Math.min(at.index, slides.length - 1));
  const slide = slides[index];
  const slideId = slide?.id;
  useEffect(() => {
    if (slideId === undefined) return;
    setAt((prev) => (prev.id === slideId && prev.index === index ? prev : { id: slideId, index }));
  }, [slideId, index]);
  useEffect(() => { if (slideId !== undefined) session.showSlide(slideId); }, [session, slideId]);

  // Követés: a kiválasztott ember diájára lépünk, amíg a felhasználó maga nem lapoz
  const [followId, setFollowId] = useState<string | null>(null);
  const others = snap.people.filter((p) => p.id !== socket.id);
  const followedSlide = others.find((p) => p.id === followId)?.slideId;
  useEffect(() => { if (followedSlide) setAt((prev) => ({ ...prev, id: followedSlide })); }, [followedSlide]);
  const show = (id: string) => {
    setFollowId(null);
    setAt((prev) => ({ ...prev, id }));
  };
  const goTo = (i: number) => {
    const target = slides[i];
    if (target) show(target.id);
  };

  const [selection, setSelection] = useState<{ slideId: string; shapeId: string } | null>(null);
  const selected = selection && selection.slideId === slideId ? slide?.shapes.find((s) => s.id === selection.shapeId && !s.locked) : undefined;
  const editingId = held && held.slideId === slideId && slide?.shapes.some((s) => s.id === held.shapeId) ? held.shapeId : undefined;
  // Elhagytuk a diát, vagy törölték a dobozt: engedjük el
  useEffect(() => { if (held && file && !editingId) session.release(); }, [session, held, file, editingId]);
  const otherLocks = snap.locks.filter((l) => l.slideId === slideId && l.id !== socket.id);
  const textLocked = !!selected && otherLocks.some((l) => l.shapeId === selected.id);

  const [notice, setNotice] = useState<string | null>(null);
  // Before the next effect: a refused new slide changes the slide and brings its notice in one step
  useEffect(() => setNotice(null), [slideId]);
  useEffect(() => { if (snap.notice) setNotice(snap.notice.text); }, [snap.notice]);
  useEffect(() => {
    if (!notice) return undefined;
    const timer = setTimeout(() => setNotice(null), NOTICE_MS);
    return () => clearTimeout(timer);
  }, [notice]);

  const submit = (op: Op): boolean => {
    const ok = session.submit(op);
    if (!ok) setNotice(REFUSED);
    return ok;
  };
  const patch = (shapeId: string, change: ShapePatch) => { if (slideId) submit({ type: 'patch', slideId, shapeId, patch: change }); };
  const editText = (shape: Shape) => {
    if (slideId && shape.paragraphs && shape.id !== editingId) session.lock({ slideId, shapeId: shape.id });
  };
  const removeSelected = () => { if (selected && !textLocked) patch(selected.id, { deleted: true }); };

  const addText = () => {
    if (!file || !slideId) return;
    const { width, height } = file.deck;
    const id = newId('a');
    const box = { x: Math.round(width / 4), y: Math.round(height * 0.4), w: Math.round(width / 2), h: Math.round(height / 6) };
    if (!submit({ type: 'addShape', slideId, shape: { id, kind: 'text' }, patch: { ...box, text: [''], style: { size: 24 } } })) return;
    setSelection({ slideId, shapeId: id });
    session.lock({ slideId, shapeId: id });
  };

  const addImage = async (picked: File) => {
    if (!file || !slideId) return;
    try {
      const src = await uploadFile(picked, IMAGE_URL);
      const natural = await imageSize(src);
      const { width, height } = file.deck;
      const scale = Math.min(width / 2 / natural.width, height / 2 / natural.height);
      const w = Math.round(natural.width * scale);
      const h = Math.round(natural.height * scale);
      const id = newId('a');
      const box = { x: Math.round((width - w) / 2), y: Math.round((height - h) / 2), w, h };
      if (submit({ type: 'addShape', slideId, shape: { id, kind: 'image', src }, patch: box })) setSelection({ slideId, shapeId: id });
    } catch (err) {
      setNotice(errorText(err));
    }
  };

  const addSlide = (copyFrom?: string) => {
    const id = newId('n');
    if (submit({ type: 'addSlide', id, index: index + 1, ...(copyFrom ? { copyFrom } : {}) })) show(id);
  };
  const deleteSlide = () => {
    if (slideId && window.confirm(`Biztosan törlöd a(z) ${index + 1}. diát? Mindenkinek törlődik.`)) submit({ type: 'removeSlide', slideId });
  };
  const moveSlide = (id: string, to: number) => { submit({ type: 'moveSlide', slideId: id, index: to }); };

  const [exporting, setExporting] = useState(false);
  const download = async () => {
    if (!file || !state || !snap.deck) return;
    setExporting(true);
    try {
      saveFile(await exportPptx(file.bytes, state, loadBytes), `${snap.deck.name.replace(/\.pptx$/i, '')}.pptx`);
    } catch (err) {
      setNotice(errorText(err));
    } finally {
      setExporting(false);
    }
  };

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      if (e.defaultPrevented || e.ctrlKey || e.metaKey || e.altKey) return;
      if (e.target instanceof Element && e.target.closest('input, textarea, select, [contenteditable=true], [role=menu]')) return;
      if (e.key === 'ArrowLeft' || e.key === 'ArrowUp' || e.key === 'PageUp') goTo(index - 1);
      else if (e.key === 'ArrowRight' || e.key === 'ArrowDown' || e.key === 'PageDown') goTo(index + 1);
      else if ((e.key === 'Delete' || e.key === 'Backspace') && selected) removeSelected();
      else if (e.key === 'Escape' && selected) setSelection(null);
      else return;
      e.preventDefault();
    };
    window.addEventListener('keydown', onKey);
    return () => window.removeEventListener('keydown', onKey);
  });

  // Az üres dobozban még nincs szövegrész, ezért a módosítás stílusa az első
  const styleOf = (shape: Shape): TextStyle => {
    const first = shape.paragraphs?.[0];
    const run = shape.paragraphs?.flatMap((p) => p.runs)[0];
    return {
      ...(run && { bold: !!run.bold, italic: !!run.italic }),
      ...(run?.size && { size: run.size }),
      ...(run?.color && { color: run.color }),
      ...(first?.align && { align: first.align }),
      ...(slideId && state?.patches[slideId]?.[shape.id]?.style)
    };
  };

  const fatal = snap.status === 'deleted' ? 'Ezt a diasort közben törölték.' : fileError ?? (state ? null : snap.error);
  const subtitle = slide ? `${index + 1}. dia / ${slides.length} · ${others.length + 1} szerkesztő · automatikus mentés` : 'Betöltés...';

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 relative select-none">
      <ActivityHeader icon={<Presentation />} title={snap.deck?.name ?? 'Diák'} subtitle={subtitle} onBack={onBack} backLabel="Vissza a diasorokhoz">
        <Button kind="glass" onClick={() => void download()} disabled={!slide || exporting} title="Letöltés .pptx fájlként" aria-label="Letöltés .pptx fájlként" className="px-3 sm:px-4">
          <Download className="w-4 h-4" />
          <span className="hidden sm:inline">{exporting ? 'Készül...' : 'Letöltés'}</span>
        </Button>
      </ActivityHeader>

      {fatal || !slide || !file || !state ? (
        <div className="flex-1 flex flex-col items-center justify-center gap-4 p-6 text-center text-sm text-fg-muted">
          <p role={fatal ? 'alert' : 'status'}>{fatal ?? 'Diasor betöltése...'}</p>
          {fatal && (
            <div className="flex gap-2">
              {!state && snap.status !== 'deleted' && <Button onClick={() => session.retry()}>Újra</Button>}
              <Button kind="glass" onClick={onBack}>Vissza a diasorokhoz</Button>
            </div>
          )}
        </div>
      ) : (
        <div className="flex-1 min-h-0 flex flex-col-reverse sm:flex-row gap-3 px-3 sm:px-4 pb-3">
          <SlideStrip
            slides={slides} state={state} width={file.deck.width} height={file.deck.height} index={index} people={others}
            onSelect={goTo} onAdd={() => addSlide()} onDuplicate={() => addSlide(slide.id)} onDelete={deleteSlide} onMove={moveSlide}
          />
          <div className="flex-1 min-h-0 min-w-0 flex flex-col gap-2">
            <SlideToolbar
              shapeKey={selected && `${slide.id}/${selected.id}`}
              style={selected?.paragraphs ? styleOf(selected) : null}
              textLocked={textLocked}
              editing={!!editingId && editingId === selected?.id}
              onStyle={(style) => { if (selected) patch(selected.id, { style }); }}
              onEditText={() => { if (selected) editText(selected); }}
              onAddText={addText}
              onAddImage={(picked) => void addImage(picked)}
              onDelete={removeSelected}
            />
            {others.length > 0 && (
              <div className="flex items-center gap-1.5 overflow-x-auto scrollbar-none flex-shrink-0" aria-label="Ki melyik dián van" role="group">
                {others.map((p) => {
                  const on = slides.findIndex((s) => s.id === p.slideId);
                  const following = p.id === followId;
                  return (
                    <button
                      key={p.id}
                      type="button"
                      aria-pressed={following}
                      title={following ? `${p.name} követésének leállítása` : `${p.name} követése`}
                      onClick={() => setFollowId(following ? null : p.id)}
                      className={`inline-flex items-center gap-1.5 h-8 pl-1 pr-2.5 rounded-full border text-xs font-semibold whitespace-nowrap flex-shrink-0 transition focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow ${
                        following ? 'bg-accent-blue/20 border-accent-blue text-fg' : 'bg-surface-2/70 border-white/10 text-fg-muted hover:text-fg'
                      }`}
                    >
                      <Avatar user={participants.find((u) => u.id === p.id) ?? null} username={p.name} size={24} />
                      {p.name}{on >= 0 && ` · ${on + 1}. dia`}{following && ' · követed'}
                    </button>
                  );
                })}
              </div>
            )}
            {snap.status === 'offline' && (
              <div role="alert" className="flex items-center gap-3 px-3 py-2 rounded-xl bg-warn/10 border border-warn/35 text-warn text-xs font-semibold flex-shrink-0">
                <span className="flex-1">
                  {snap.error ?? 'Megszakadt a kapcsolat a szerverrel.'} A folytatáshoz lépj ki a hangcsatornából, majd vissza. A még el nem küldött módosításaid kilépéskor elvesznek.
                </span>
                <Button kind="glass" onClick={() => session.retry()} className="!h-8 !px-3 text-xs">Újra</Button>
              </div>
            )}
            {notice && <div role="alert" className="px-3 py-2 rounded-xl bg-danger/10 border border-danger/35 text-danger text-xs font-semibold flex-shrink-0">{notice}</div>}
            <div className="flex-1 min-h-0 flex items-center justify-center" style={{ containerType: 'size' }}>
              <div className="shadow-2xl ring-1 ring-white/10" style={{ width: `min(100cqw, calc(100cqh * ${file.deck.width / file.deck.height}))` }}>
                <SlideCanvas
                  key={slide.id}
                  slide={slide} width={file.deck.width} height={file.deck.height}
                  selectedId={selected?.id} editingId={editingId} otherLocks={otherLocks}
                  onSelect={(shapeId) => setSelection(shapeId ? { slideId: slide.id, shapeId } : null)}
                  onPatch={patch} onEdit={editText} onTextCut={() => setNotice(TEXT_CUT)} onEditDone={(escaped) => {
                    session.release();
                    // Otherwise a Backspace meant for the text would delete the box
                    if (escaped) setSelection(null);
                  }}
                />
              </div>
            </div>
            <div className="flex items-center justify-center gap-3 flex-shrink-0">
              <IconButton label="Előző dia" disabled={index === 0} onClick={() => goTo(index - 1)} className="disabled:opacity-40"><ChevronLeft className="w-5 h-5" /></IconButton>
              <span className="text-sm font-semibold text-fg tabular-nums">{index + 1} / {slides.length}</span>
              <IconButton label="Következő dia" disabled={index >= slides.length - 1} onClick={() => goTo(index + 1)} className="disabled:opacity-40"><ChevronRight className="w-5 h-5" /></IconButton>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
