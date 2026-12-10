import React, { useState, useRef, useEffect, type PointerEvent } from 'react';
import { PenTool, Plus, Trash2, Download, X } from 'lucide-react';
import type { SocketLike } from '../../../../shared/services/socket/SocketLike';
import { isRecord, stringField } from '../../../../shared/lib/guards';
import type { CurrentUser, PresenceUser } from '../../../../shared/types';
import { Button, IconButton } from '../../../../shared/ui/controls';
import ActivityHeader from '../../ActivityHeader';
import type { Whiteboard } from '../../../voice-room/types';
import {
  VIRTUAL_HEIGHT, VIRTUAL_WIDTH, drawStroke, isShapeTool, parseStroke, toVirtual, toolPen,
  type Point, type Stroke, type WhiteboardTool
} from '../lib/strokes';
import WhiteboardToolbar from './WhiteboardToolbar';
import NewBoardModal from './NewBoardModal';

interface WhiteboardViewProps {
  channelId: string | undefined;
  socket: SocketLike | null | undefined;
  currentUser: CurrentUser | null;
  whiteboards?: Whiteboard[];
  activeBoardId: string | null;
  onSelectBoard: (boardId: string) => void;
  onCreateBoard: (title: string) => void;
  onDeleteBoard: (boardId: string) => void;
  onClose: () => void;
  /** Room members for the header avatar stack. */
  participants?: PresenceUser[];
}

const CURSOR_MS = 1500;

export default function WhiteboardView({
  channelId,
  socket,
  currentUser,
  whiteboards = [],
  activeBoardId,
  onSelectBoard,
  onCreateBoard,
  onDeleteBoard,
  onClose,
  participants = []
}: WhiteboardViewProps) {
  const [tool, setTool] = useState<WhiteboardTool>('brush');
  const [color, setColor] = useState('#5865F2');
  const [size, setSize] = useState(8);
  const [newBoardTitle, setNewBoardTitle] = useState('');
  const [showNewBoardModal, setShowNewBoardModal] = useState(false);
  const [activeDrawer, setActiveDrawer] = useState<string | null>(null);
  // Last stroke end per remote drawer, shown as a name tag (Figma cursors)
  const [cursors, setCursors] = useState<Record<string, Point>>({});
  const cursorTimersRef = useRef<Record<string, ReturnType<typeof setTimeout>>>({});

  const mainCanvasRef = useRef<HTMLCanvasElement>(null);
  const previewCanvasRef = useRef<HTMLCanvasElement>(null);
  const isDrawingRef = useRef(false);
  const startPointRef = useRef<Point>({ x: 0, y: 0 });
  const prevPointRef = useRef<Point>({ x: 0, y: 0 });
  const drawerTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const mainContext = () => mainCanvasRef.current?.getContext('2d');

  const clearCanvasVisual = () => {
    const ctx = mainContext();
    if (ctx) {
      ctx.fillStyle = '#ffffff';
      ctx.fillRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
    }
  };

  // Visszajelzés, hogy ki rajzol / ki törölt
  const showDrawer = (label: string, ms: number) => {
    setActiveDrawer(label);
    if (drawerTimeoutRef.current) clearTimeout(drawerTimeoutRef.current);
    drawerTimeoutRef.current = setTimeout(() => setActiveDrawer(null), ms);
  };

  // Aktív tábla betöltése szerverről
  useEffect(() => {
    if (!activeBoardId || !socket) return undefined;

    clearCanvasVisual();

    // Lekérjük a tábla teljes előzményét
    socket.emit('whiteboard:get', {
      channelId,
      boardId: activeBoardId
    });

    const isActiveBoard = (payload: unknown) => stringField(payload, 'boardId') === activeBoardId;

    const handleBoardData = (payload: unknown) => {
      if (!isActiveBoard(payload) || !isRecord(payload) || !Array.isArray(payload.strokes)) return;
      const ctx = mainContext();
      if (!ctx) return;
      clearCanvasVisual();
      payload.strokes.forEach((raw: unknown) => {
        const stroke = parseStroke(raw);
        if (stroke) drawStroke(ctx, stroke);
      });
    };

    const handleRemoteStroke = (payload: unknown) => {
      const stroke = isRecord(payload) ? parseStroke(payload.stroke) : null;
      if (!isActiveBoard(payload) || !stroke || !mainCanvasRef.current) return;
      drawStroke(mainContext(), stroke);
      const sender = stringField(payload, 'senderName') ?? '';
      showDrawer(sender, 1200);
      if (sender) {
        setCursors((prev) => ({ ...prev, [sender]: { x: stroke.x1, y: stroke.y1 } }));
        clearTimeout(cursorTimersRef.current[sender]);
        cursorTimersRef.current[sender] = setTimeout(() => {
          setCursors(({ [sender]: _gone, ...rest }) => rest);
        }, CURSOR_MS);
      }
    };

    const handleBoardCleared = (payload: unknown) => {
      if (!isActiveBoard(payload)) return;
      clearCanvasVisual();
      showDrawer(`${stringField(payload, 'clearedBy')} (törölte a rajzot)`, 1500);
    };

    socket.on('whiteboard:data', handleBoardData);
    socket.on('whiteboard:stroke', handleRemoteStroke);
    socket.on('whiteboard:cleared', handleBoardCleared);

    return () => {
      socket.off('whiteboard:data', handleBoardData);
      socket.off('whiteboard:stroke', handleRemoteStroke);
      socket.off('whiteboard:cleared', handleBoardCleared);
      if (drawerTimeoutRef.current) clearTimeout(drawerTimeoutRef.current);
      Object.values(cursorTimersRef.current).forEach(clearTimeout);
      cursorTimersRef.current = {};
      setCursors({});
    };
  }, [activeBoardId, channelId, socket]);

  // Koordináta normalizálás a pointer eseményből
  const getCoordinates = (e: PointerEvent<HTMLCanvasElement>): Point => {
    const canvas = previewCanvasRef.current;
    if (!canvas) return { x: 0, y: 0 };
    return toVirtual(e.clientX ?? 0, e.clientY ?? 0, canvas.getBoundingClientRect());
  };

  const sendStroke = (stroke: Stroke) => {
    socket?.emit('whiteboard:draw', {
      channelId,
      boardId: activeBoardId,
      stroke
    });
  };

  const shapeFromStart = (shapeType: 'line' | 'rect' | 'circle', end: Point): Stroke => ({
    type: 'shape',
    shapeType,
    x0: startPointRef.current.x,
    y0: startPointRef.current.y,
    x1: end.x,
    y1: end.y,
    ...toolPen(tool, color, size)
  });

  // Rajzolási események (Pointer)
  const handlePointerDown = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!activeBoardId) return;
    const coords = getCoordinates(e);
    isDrawingRef.current = true;
    startPointRef.current = coords;
    prevPointRef.current = coords;
  };

  const handlePointerMove = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !activeBoardId) return;
    const currentCoords = getCoordinates(e);

    if (isShapeTool(tool)) {
      // Alakzat előnézet a previewCanvas-on
      const previewCtx = previewCanvasRef.current?.getContext('2d');
      if (previewCtx) {
        previewCtx.clearRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
        drawStroke(previewCtx, shapeFromStart(tool, currentCoords));
      }
      return;
    }

    const stroke: Stroke = {
      type: 'line',
      x0: prevPointRef.current.x,
      y0: prevPointRef.current.y,
      x1: currentCoords.x,
      y1: currentCoords.y,
      ...toolPen(tool, color, size)
    };
    drawStroke(mainContext(), stroke); // helyi kirajzolás azonnal
    sendStroke(stroke);
    prevPointRef.current = currentCoords;
  };

  const handlePointerUp = (e: PointerEvent<HTMLCanvasElement>) => {
    if (!isDrawingRef.current || !activeBoardId) return;
    isDrawingRef.current = false;
    const currentCoords = getCoordinates(e);

    if (isShapeTool(tool)) {
      // Előnézet törlése, majd végleges kirajzolás
      previewCanvasRef.current?.getContext('2d')?.clearRect(0, 0, VIRTUAL_WIDTH, VIRTUAL_HEIGHT);
      const stroke = shapeFromStart(tool, currentCoords);
      drawStroke(mainContext(), stroke);
      sendStroke(stroke);
    }
  };

  const handleClearBoard = () => {
    if (!activeBoardId) return;
    if (window.confirm('Biztosan törölni szeretnéd a teljes rajzot a tábláról? Mindenkinek törlődni fog.')) {
      clearCanvasVisual();
      socket?.emit('whiteboard:clear', {
        channelId,
        boardId: activeBoardId
      });
    }
  };

  const activeBoard = whiteboards.find((b) => b.id === activeBoardId);

  const handleDownload = () => {
    if (!mainCanvasRef.current) return;
    const link = document.createElement('a');
    link.download = `${activeBoard ? activeBoard.title : 'paint_rajz'}.png`;
    link.href = mainCanvasRef.current.toDataURL('image/png');
    link.click();
  };

  const handleCreate = () => {
    onCreateBoard(newBoardTitle.trim() || `${currentUser?.username} Rajza`);
    setNewBoardTitle('');
    setShowNewBoardModal(false);
  };

  const subtitle = activeDrawer
    ? `${activeDrawer} épp rajzol...`
    : [activeBoard?.title ?? 'Nincs megnyitott tábla', participants.length > 0 && `${participants.length} alkotó élőben`, activeBoard && 'automatikus mentés']
      .filter(Boolean).join(' · ');

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 relative select-none">
      <ActivityHeader icon={<PenTool />} title="Rajztábla" subtitle={subtitle} onBack={onClose} participants={participants}>
        <Button kind="glass" onClick={() => setShowNewBoardModal(true)} title="Új Rajztábla Indítása" className="px-3 sm:px-4">
          <Plus className="w-4 h-4" />
          <span className="hidden sm:inline">Új tábla</span>
        </Button>
      </ActivityHeader>

      <div className="flex-1 min-h-0 flex flex-col sm:flex-row gap-3 px-3 sm:px-4 pb-3">
        {/* Paint eszköztár (függőleges sín) */}
        {activeBoardId ? (
          <WhiteboardToolbar tool={tool} setTool={setTool} color={color} setColor={setColor} size={size} setSize={setSize}>
            <IconButton label="Kép letöltése PNG-ként" onClick={handleDownload} className="flex-shrink-0 !bg-transparent !border-transparent">
              <Download className="w-4 h-4" />
            </IconButton>
            <IconButton label="Vászon törlése (Mindenkinek törli)" onClick={handleClearBoard} className="flex-shrink-0 !bg-transparent !border-transparent hover:!text-danger">
              <Trash2 className="w-4 h-4" />
            </IconButton>
          </WhiteboardToolbar>
        ) : null}

        {/* Színpad: pontrács, tábla fülek, vászon */}
        <div
          className="flex-1 min-h-0 min-w-0 relative rounded-3xl border border-white/[0.08] bg-ground/80 overflow-hidden flex flex-col"
          style={{ backgroundImage: 'radial-gradient(rgb(var(--text-muted)/0.16) 1px, transparent 1px)', backgroundSize: '22px 22px' }}
        >
          {whiteboards.length > 0 && (
            <div className="flex items-center gap-1 m-3 mb-0 p-1 self-start max-w-[calc(100%-1.5rem)] rounded-xl bg-surface-1/70 border border-white/[0.08] backdrop-blur-xl overflow-x-auto scrollbar-none flex-shrink-0">
              {whiteboards.map((b) => {
                const isActive = b.id === activeBoardId;
                return (
                  <div
                    key={b.id}
                    onClick={() => onSelectBoard(b.id)}
                    className={`flex items-center gap-1.5 pl-2.5 pr-1 py-1 rounded-lg text-xs font-semibold cursor-pointer transition flex-shrink-0 ${
                      isActive ? 'bg-accent-blue/20 text-fg' : 'text-fg-muted hover:text-fg hover:bg-surface-3/60'
                    }`}
                  >
                    <span className="truncate max-w-[130px]">{b.title}</span>
                    {b.creatorName && <span className="text-[10px] font-normal opacity-70 truncate">({b.creatorName})</span>}
                    <button
                      type="button"
                      onClick={(e) => {
                        e.stopPropagation();
                        if (window.confirm(`Biztosan törölni szeretnéd a(z) "${b.title}" táblát mindenkitől?`)) {
                          onDeleteBoard(b.id);
                        }
                      }}
                      title="Tábla törlése"
                      aria-label={`${b.title} tábla törlése`}
                      className="w-5 h-5 rounded-md hover:bg-surface-3 flex items-center justify-center transition"
                    >
                      <X className="w-3 h-3" />
                    </button>
                  </div>
                );
              })}
            </div>
          )}

          <div className="flex-1 min-h-0 p-3 sm:p-5 flex items-center justify-center overflow-hidden" style={{ containerType: 'size' }}>
            {activeBoardId ? (
              <div
                className="relative bg-white rounded-2xl shadow-2xl overflow-hidden ring-1 ring-white/10"
                style={{ aspectRatio: `${VIRTUAL_WIDTH} / ${VIRTUAL_HEIGHT}`, width: `min(100cqw, calc(100cqh * ${VIRTUAL_WIDTH / VIRTUAL_HEIGHT}))` }}
              >
                {/* Alap vászon (mindenki rajzai) */}
                <canvas
                  ref={mainCanvasRef}
                  width={VIRTUAL_WIDTH}
                  height={VIRTUAL_HEIGHT}
                  className="absolute inset-0 w-full h-full pointer-events-none"
                />

                {/* Előnézet vászon (alakzat húzás közben) + eseménykezelő */}
                <canvas
                  ref={previewCanvasRef}
                  width={VIRTUAL_WIDTH}
                  height={VIRTUAL_HEIGHT}
                  onPointerDown={handlePointerDown}
                  onPointerMove={handlePointerMove}
                  onPointerUp={handlePointerUp}
                  onPointerLeave={handlePointerUp}
                  className="absolute inset-0 w-full h-full cursor-crosshair touch-none"
                />

                {/* Távoli rajzolók névcímkéi */}
                {Object.entries(cursors).map(([name, p]) => (
                  <span
                    key={name}
                    className="absolute pointer-events-none px-1.5 py-0.5 rounded-md bg-accent-cyan text-on-accent text-[10px] font-bold shadow-md whitespace-nowrap transition-all duration-100"
                    style={{ left: `${(p.x / VIRTUAL_WIDTH) * 100}%`, top: `${(p.y / VIRTUAL_HEIGHT) * 100}%`, transform: 'translate(6px, 6px)' }}
                  >
                    {name}
                  </span>
                ))}
              </div>
            ) : (
              /* Ha még nincs létrehozott tábla a szobában */
              <div className="text-center p-8 bg-surface-1/70 backdrop-blur-xl rounded-3xl border border-white/[0.08] max-w-md shadow-2xl">
                <div className="w-16 h-16 rounded-2xl bg-accent-blue/15 border border-accent-blue/40 text-accent-blue flex items-center justify-center mx-auto mb-4">
                  <PenTool className="w-8 h-8" />
                </div>
                <h3 className="text-xl font-bold text-fg mb-2">
                  Közös Paint & Rajztábla
                </h3>
                <p className="text-sm text-fg-muted mb-6 leading-relaxed">
                  Még nincs megnyitott rajztábla ebben a hangcsatornában.
                  Indíts egy újat, amibe minden szobában lévő társad valós időben belerajzolhat!
                </p>
                <Button onClick={() => setShowNewBoardModal(true)} className="mx-auto">
                  <Plus className="w-5 h-5" />
                  <span>Első Rajztábla Indítása</span>
                </Button>
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Új Tábla Modal */}
      {showNewBoardModal && (
        <NewBoardModal
          username={currentUser?.username}
          title={newBoardTitle}
          onTitleChange={setNewBoardTitle}
          onCreate={handleCreate}
          onCancel={() => setShowNewBoardModal(false)}
        />
      )}
    </div>
  );
}
