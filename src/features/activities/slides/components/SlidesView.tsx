import React, { useCallback, useEffect, useState, type ChangeEvent } from 'react';
import { Presentation, Trash2, Upload } from 'lucide-react';
import { useSocketEvents } from '../../../../shared/hooks/useSocketEvents';
import { isRecord } from '../../../../shared/lib/guards';
import type { SocketLike } from '../../../../shared/services/socket/SocketLike';
import type { PresenceUser } from '../../../../shared/types';
import { IconButton } from '../../../../shared/ui/controls';
import ActivityHeader from '../../ActivityHeader';
import { errorText, uploadFile } from '../lib/files';
import { MAX_SLIDES } from '../lib/ops';
import { parsePptx } from '../lib/pptx';
import { BAD_REPLY, DECK_URL, MAX_DECKS, parseDecks, request, type DeckSummary, type Reply } from '../lib/protocol';
import DeckEditor from './DeckEditor';

interface SlidesViewProps {
  channelId: string;
  socket: SocketLike;
  participants?: PresenceUser[];
  onClose: () => void;
}

// Közös diák: a szoba diasorainak listája, feltöltés, és a megnyitott diasor szerkesztője
export default function SlidesView({ channelId, socket, participants = [], onClose }: SlidesViewProps) {
  const [decks, setDecks] = useState<DeckSummary[] | null>(null);
  const [openId, setOpenId] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [uploading, setUploading] = useState(false);

  const load = useCallback(() => request(socket, 'slides:list', { channelId }, (reply) => {
    if (reply.ok) setDecks(parseDecks(reply.data.decks));
    setError(reply.ok ? null : reply.error);
  }), [socket, channelId]);
  useEffect(load, [load]);
  useSocketEvents(socket, {
    'slides:list': (p) => { if (isRecord(p) && p.channelId === channelId) setDecks(parseDecks(p.decks)); },
    connect: load,
    'voice:joined': load
  });

  const create = async (file: File) => {
    if (decks && decks.length >= MAX_DECKS) {
      setError(`Egy csatornában legfeljebb ${MAX_DECKS} diasor lehet. Törölj egyet, mielőtt újat töltesz fel.`);
      return;
    }
    setUploading(true);
    setError(null);
    try {
      // Előbb beolvassuk, hogy hibás fájl ne kerüljön fel a szerverre
      const parsed = await parsePptx(new Uint8Array(await file.arrayBuffer()));
      const slideIds = parsed.deck.slides.map((s) => s.id);
      parsed.dispose();
      if (slideIds.length === 0) throw new Error('Ebben a fájlban nincs dia.');
      if (slideIds.length > MAX_SLIDES) throw new Error(`Legfeljebb ${MAX_SLIDES} diás fájl nyitható meg.`);
      const fileUrl = await uploadFile(file, DECK_URL);
      const name = file.name.replace(/\.pptx$/i, '').trim().slice(0, 200) || 'Diasor';
      const reply = await new Promise<Reply>((done) => request(socket, 'slides:create', { channelId, name, fileUrl, slideIds }, done));
      if (!reply.ok) throw new Error(reply.error);
      if (typeof reply.data.deckId !== 'string') throw new Error(BAD_REPLY);
      setOpenId(reply.data.deckId);
    } catch (err) {
      setError(errorText(err));
    } finally {
      setUploading(false);
    }
  };

  const pick = (e: ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    e.target.value = '';
    if (file) void create(file);
  };

  const remove = (deck: DeckSummary) => {
    if (!window.confirm(`Biztosan törlöd a(z) "${deck.name}" diasort? Mindenkinek törlődik, a módosításokkal együtt.`)) return;
    request(socket, 'slides:delete', { channelId, deckId: deck.id }, (reply) => setError(reply.ok ? null : reply.error));
  };

  if (openId) {
    return <DeckEditor key={openId} channelId={channelId} deckId={openId} socket={socket} participants={participants} onBack={() => setOpenId(null)} />;
  }

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 relative">
      <ActivityHeader icon={<Presentation />} title="Diák" subtitle="Közös PowerPoint szerkesztés" onBack={onClose} participants={participants}>
        <label className={`relative inline-flex items-center justify-center gap-2 h-10 px-4 rounded-xl text-sm font-semibold transition bg-accent-grad text-on-accent hover:brightness-110 cursor-pointer focus-within:outline focus-within:outline-2 focus-within:outline-glow ${uploading ? 'opacity-50 pointer-events-none' : ''}`}>
          <Upload className="w-4 h-4" />
          <span>{uploading ? 'Feltöltés...' : 'Feltöltés'}</span>
          <input type="file" accept=".pptx" aria-label="PPTX fájl feltöltése" disabled={uploading} onChange={pick} className="sr-only" />
        </label>
      </ActivityHeader>
      <div className="flex-1 min-h-0 overflow-y-auto px-3 sm:px-4 pb-4">
        {error && <div role="alert" className="mb-3 px-3 py-2 rounded-xl bg-danger/10 border border-danger/35 text-danger text-sm">{error}</div>}
        {decks === null ? (
          !error && <p role="status" className="p-6 text-center text-sm text-fg-muted">Diasorok betöltése...</p>
        ) : decks.length === 0 ? (
          <p className="max-w-md mx-auto mt-10 p-8 text-center text-sm text-fg-muted leading-relaxed bg-surface-1/70 rounded-3xl border border-white/[0.08]">
            Még nincs diasor ebben a hangcsatornában. Tölts fel egy .pptx fájlt, és a szobában lévőkkel egyszerre szerkeszthetitek.
          </p>
        ) : (
          <ul className="grid gap-2 sm:grid-cols-2 xl:grid-cols-3">
            {decks.map((deck) => (
              <li key={deck.id} className="flex items-center gap-2 p-2 rounded-2xl bg-surface-1/55 border border-white/[0.08] hover:border-accent-blue/40 transition">
                <button type="button" onClick={() => setOpenId(deck.id)} className="flex-1 min-w-0 flex items-center gap-3 p-1.5 rounded-xl text-left focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow">
                  <span className="w-11 h-11 rounded-xl bg-accent-blue/15 text-accent-blue flex items-center justify-center flex-shrink-0"><Presentation className="w-5 h-5" /></span>
                  <span className="min-w-0">
                    <span className="block text-sm font-semibold text-fg truncate">{deck.name}</span>
                    <span className="block text-xs text-fg-muted truncate">{deck.createdBy} · {new Date(deck.createdAt).toLocaleDateString('hu-HU')}</span>
                  </span>
                </button>
                <IconButton label={`${deck.name} törlése`} onClick={() => remove(deck)} className="flex-shrink-0 hover:!text-danger"><Trash2 className="w-4 h-4" /></IconButton>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
