import React, { useState, useEffect, useRef, useMemo, type ChangeEvent, type FormEvent, type KeyboardEvent, type MouseEvent, type UIEvent } from 'react';
import Prism from 'prismjs';
import { findNode, type CodeFileNode, type CodeTreeNode } from '../../../../shared/lib/codeTree';
import 'prismjs/themes/prism-tomorrow.css';

// Prism nyelvi komponensek
import 'prismjs/components/prism-javascript';
import 'prismjs/components/prism-typescript';
import 'prismjs/components/prism-jsx';
import 'prismjs/components/prism-tsx';
import 'prismjs/components/prism-css';
import 'prismjs/components/prism-python';
import 'prismjs/components/prism-json';
import 'prismjs/components/prism-markup';
import 'prismjs/components/prism-c';
import 'prismjs/components/prism-cpp';
import 'prismjs/components/prism-java';
import 'prismjs/components/prism-markdown';
import 'prismjs/components/prism-sql';

import {
  Folder,
  FilePlus,
  FolderPlus,
  Download,
  X,
  Code2,
  Copy,
  Check
} from 'lucide-react';
import { stringField } from '../../../../shared/lib/guards';
import type { SocketLike } from '../../../../shared/services/socket/SocketLike';
import type { CurrentUser, PresenceUser } from '../../../../shared/types';
import { Button, IconButton } from '../../../../shared/ui/controls';
import ActivityHeader from '../../ActivityHeader';
import { escapeHtml, getLanguageFromFilename, insertIndent } from '../lib/editorText';
import CodeFileIcon from './CodeFileIcon';
import CodeFileTree, { type CodeNodeType } from './CodeFileTree';
import CodeNodeNameModal from './CodeNodeNameModal';

type CreateModalState = { isOpen: boolean; type: CodeNodeType; parentId: string };
type RenameModalState = { isOpen: boolean; nodeId: string | null; currentName: string };

interface CodeEditorViewProps {
  channelId: string | undefined;
  socket: SocketLike | null | undefined;
  currentUser: CurrentUser | null;
  treeData: CodeTreeNode | null;
  onLocalChange?: (fileId: string, content: string) => void;
  onClose: () => void;
  /** Room members for the header avatar stack. */
  participants?: PresenceUser[];
}

const LINE_HEIGHT = 24; // leading-6
const CODE_PAD = 12; // p-3

export default function CodeEditorView({
  channelId,
  socket,
  currentUser,
  treeData,
  onLocalChange,
  onClose,
  participants = []
}: CodeEditorViewProps) {
  const [openFiles, setOpenFiles] = useState<string[]>([]);
  const [showTree, setShowTree] = useState(false); // Fájlfa kapcsoló kis képernyőn (csak megjelenítés)
  const [activeFileId, setActiveFileId] = useState<string | null>(null);
  const [expandedFolders, setExpandedFolders] = useState<Record<string, boolean>>({ root: true, 'folder-src': true });
  const [activeEditorNotification, setActiveEditorNotification] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [caret, setCaret] = useState({ line: 1, col: 1 });

  // Modals for Create/Rename
  const [createModal, setCreateModal] = useState<CreateModalState>({ isOpen: false, type: 'file', parentId: 'root' });
  const [renameModal, setRenameModal] = useState<RenameModalState>({ isOpen: false, nodeId: null, currentName: '' });
  const [modalInput, setModalInput] = useState('');

  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const preRef = useRef<HTMLPreElement>(null);
  const lineNumbersRef = useRef<HTMLDivElement>(null);
  const lineHighlightRef = useRef<HTMLDivElement>(null);
  const notificationTimeoutRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const activeFileNode = useMemo(() => {
    const node = activeFileId ? findNode(treeData, activeFileId) : null;
    return node?.type === 'file' ? node : null;
  }, [treeData, activeFileId]);

  // Első fájl automatikus megnyitása (csak egyszer, hogy az utolsó fül is bezárható legyen)
  const autoOpenedRef = useRef(false);
  useEffect(() => {
    if (autoOpenedRef.current || !treeData?.children) return;
    autoOpenedRef.current = true;
    const firstFile = treeData.children.find((c) => c.type === 'file');
    if (firstFile) {
      setActiveFileId(firstFile.id);
      setOpenFiles([firstFile.id]);
    }
  }, [treeData]);

  useEffect(() => setCaret({ line: 1, col: 1 }), [activeFileId]);

  // Más által törölt fájlok fülei és az aktív fájl takarítása
  useEffect(() => {
    if (!treeData) return;
    setOpenFiles((prev) => {
      const alive = prev.filter((id) => findNode(treeData, id));
      return alive.length === prev.length ? prev : alive;
    });
    setActiveFileId((prev) => (prev && !findNode(treeData, prev) ? null : prev));
  }, [treeData]);

  // Távoli fájlmódosítás figyelése
  useEffect(() => {
    if (!socket) return undefined;

    const handleFileUpdated = (payload: unknown) => {
      // Értesítés megjelenítése
      setActiveEditorNotification(`${stringField(payload, 'senderName')} épp szerkeszt...`);
      if (notificationTimeoutRef.current) clearTimeout(notificationTimeoutRef.current);
      notificationTimeoutRef.current = setTimeout(() => {
        setActiveEditorNotification(null);
      }, 1500);
    };

    socket.on('code:file-updated', handleFileUpdated);

    return () => {
      socket.off('code:file-updated', handleFileUpdated);
      if (notificationTimeoutRef.current) clearTimeout(notificationTimeoutRef.current);
    };
  }, [socket]);

  // Szinkronizált görgetés
  const handleScroll = (e: UIEvent<HTMLTextAreaElement>) => {
    const { scrollTop, scrollLeft } = e.currentTarget;
    if (preRef.current) {
      preRef.current.scrollTop = scrollTop;
      preRef.current.scrollLeft = scrollLeft;
    }
    if (lineNumbersRef.current) {
      lineNumbersRef.current.scrollTop = scrollTop;
    }
    if (lineHighlightRef.current) {
      lineHighlightRef.current.style.transform = `translateY(${-scrollTop}px)`;
    }
  };

  // Kurzor pozíció (Ln, Col) az állapotsávhoz és az aktív sor kiemeléséhez
  const updateCaret = (e: { currentTarget: HTMLTextAreaElement }) => {
    const before = e.currentTarget.value.slice(0, e.currentTarget.selectionStart).split('\n');
    setCaret({ line: before.length, col: (before[before.length - 1]?.length ?? 0) + 1 });
  };

  // Kódszerkesztés esemény
  const applyContent = (newContent: string) => {
    if (!activeFileId || !activeFileNode) return;

    // Először helyben frissítjük a fát (különben a vezérelt textarea visszaugrana), majd továbbítjuk
    onLocalChange?.(activeFileId, newContent);
    socket?.emit('code:file-change', {
      channelId,
      fileId: activeFileId,
      content: newContent
    });
  };

  const handleCodeChange = (e: ChangeEvent<HTMLTextAreaElement>) => applyContent(e.target.value);

  // Tab billentyű (2 szóköz behúzás)
  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === 'Tab') {
      e.preventDefault();
      const textarea = textareaRef.current;
      if (!textarea) return;

      const { value, caret } = insertIndent(textarea.value, textarea.selectionStart, textarea.selectionEnd);
      textarea.value = value;
      textarea.selectionStart = textarea.selectionEnd = caret;

      applyContent(value);
    }
  };

  // Fájl megnyitása
  const handleOpenFile = (file: CodeFileNode) => {
    if (!openFiles.includes(file.id)) {
      setOpenFiles((prev) => [...prev, file.id]);
    }
    setActiveFileId(file.id);
  };

  // Fül bezárása
  const handleCloseTab = (fileId: string, e: MouseEvent) => {
    e.stopPropagation();
    const updated = openFiles.filter((id) => id !== fileId);
    setOpenFiles(updated);
    if (activeFileId === fileId) {
      setActiveFileId(updated[updated.length - 1] || null);
    }
  };

  // Mappa lenyitás / becsukás
  const toggleFolder = (folderId: string) => {
    setExpandedFolders((prev) => ({
      ...prev,
      [folderId]: !prev[folderId]
    }));
  };

  // Létrehozás (Fájl vagy Mappa)
  const handleCreateSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!modalInput.trim()) return;

    socket?.emit('code:create-node', {
      channelId,
      parentId: createModal.parentId,
      name: modalInput.trim(),
      type: createModal.type
    });

    setCreateModal({ isOpen: false, type: 'file', parentId: 'root' });
    setModalInput('');
  };

  // Átnevezés
  const handleRenameSubmit = (e: FormEvent) => {
    e.preventDefault();
    if (!modalInput.trim() || !renameModal.nodeId) return;

    socket?.emit('code:rename-node', {
      channelId,
      nodeId: renameModal.nodeId,
      newName: modalInput.trim()
    });

    setRenameModal({ isOpen: false, nodeId: null, currentName: '' });
    setModalInput('');
  };

  // Törlés
  const handleDeleteNode = (node: CodeTreeNode, e: MouseEvent) => {
    e.stopPropagation();
    if (window.confirm(`Biztosan törölni szeretnéd a(z) "${node.name}" ${node.type === 'folder' ? 'mappát és tartalmát' : 'fájlt'}?`)) {
      socket?.emit('code:delete-node', {
        channelId,
        nodeId: node.id
      });
      if (openFiles.includes(node.id)) {
        handleCloseTab(node.id, e);
      }
    }
  };

  // Másolás vágólapra
  const handleCopyCode = () => {
    if (!activeFileNode?.content) return;
    navigator.clipboard.writeText(activeFileNode.content);
    setCopied(true);
    setTimeout(() => setCopied(false), 1500);
  };

  // Letöltés
  const handleDownloadFile = () => {
    if (!activeFileNode) return;
    const blob = new Blob([activeFileNode.content || ''], { type: 'text/plain;charset=utf-8' });
    const link = document.createElement('a');
    link.href = URL.createObjectURL(blob);
    link.download = activeFileNode.name;
    link.click();
  };

  // Prism szintaxis színezés
  const highlightedCode = useMemo(() => {
    if (!activeFileNode) return '';
    const code = activeFileNode.content || '';
    const lang = getLanguageFromFilename(activeFileNode.name);
    try {
      if (Prism.languages[lang]) {
        return Prism.highlight(code, Prism.languages[lang], lang);
      }
    } catch (e) {
      console.warn('Prism highlight hiba:', e);
    }
    return escapeHtml(code);
  }, [activeFileNode?.content, activeFileNode?.name]);

  const lineCount = useMemo(() => {
    if (!activeFileNode?.content) return 1;
    return activeFileNode.content.split('\n').length;
  }, [activeFileNode?.content]);

  const openCreateModal = (type: CodeNodeType, parentId: string) => {
    setCreateModal({ isOpen: true, type, parentId });
    setModalInput('');
  };

  const openRenameModal = (node: CodeTreeNode) => {
    setRenameModal({ isOpen: true, nodeId: node.id, currentName: node.name });
    setModalInput(node.name);
  };

  const editorSubtitle = activeEditorNotification
    ?? ['Valós idejű szinkronizáció aktív', participants.length > 0 && `${participants.length} szerkesztő`].filter(Boolean).join(' · ');

  return (
    <div className="flex-1 flex flex-col h-full min-h-0 relative select-none overflow-hidden">
      {/* 1. Fejléc */}
      <ActivityHeader icon={<Code2 />} title="Kód Editor" subtitle={editorSubtitle} onBack={onClose} participants={participants}>
        <IconButton label="Fájlfa megjelenítése / elrejtése" active={showTree} onClick={() => setShowTree((v) => !v)} className="md:hidden">
          <Folder className="w-4 h-4" />
        </IconButton>
        <Button kind="glass" onClick={handleCopyCode} disabled={!activeFileNode} title="Kód másolása" className="px-3 sm:px-4">
          {copied ? <Check className="w-4 h-4 text-online" /> : <Copy className="w-4 h-4" />}
          <span className="hidden sm:inline">{copied ? 'Másolva!' : 'Másolás'}</span>
        </Button>
        <Button kind="glass" onClick={handleDownloadFile} disabled={!activeFileNode} title="Fájl letöltése gépre" className="px-3 sm:px-4">
          <Download className="w-4 h-4" />
          <span className="hidden sm:inline">Letöltés</span>
        </Button>
      </ActivityHeader>

      {/* 2. Munkaterület panel: bal oldalon Fájlfa, jobb oldalon Kódszerkesztő */}
      <div className="flex-1 flex min-h-0 overflow-hidden relative mx-3 sm:mx-4 mb-3 rounded-3xl border border-white/[0.08] bg-ground/80 backdrop-blur-xl">
        {/* Bal Oldal: Fájlkezelő Explorer */}
        <div className={`${showTree ? 'flex absolute inset-y-0 left-0 z-30 shadow-2xl bg-surface-1' : 'hidden'} md:flex md:static md:bg-surface-1/30 w-64 max-w-[80%] border-r border-white/[0.06] flex-col flex-shrink-0 select-none`}>
          <div className="h-12 px-4 flex items-center justify-between text-[11px] font-bold text-fg-faint uppercase tracking-[0.14em] flex-shrink-0">
            <span>Fájlok & Mappák</span>
            <div className="flex items-center gap-0.5">
              <button
                type="button"
                onClick={() => {
                  setCreateModal({ isOpen: true, type: 'file', parentId: 'root' });
                  setModalInput('');
                }}
                title="Új fájl létrehozása a gyökérben"
                aria-label="Új fájl létrehozása a gyökérben"
                className="p-1.5 hover:bg-surface-3 text-fg-muted hover:text-fg rounded-lg transition"
              >
                <FilePlus className="w-4 h-4" />
              </button>
              <button
                type="button"
                onClick={() => {
                  setCreateModal({ isOpen: true, type: 'folder', parentId: 'root' });
                  setModalInput('');
                }}
                title="Új mappa létrehozása a gyökérben"
                aria-label="Új mappa létrehozása a gyökérben"
                className="p-1.5 hover:bg-surface-3 text-fg-muted hover:text-fg rounded-lg transition"
              >
                <FolderPlus className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Fájlfa lista */}
          <div className="flex-1 overflow-y-auto px-2 pb-2 space-y-0.5">
            <CodeFileTree
              node={treeData}
              expandedFolders={expandedFolders}
              activeFileId={activeFileId}
              onToggleFolder={toggleFolder}
              onOpenFile={handleOpenFile}
              onCreate={openCreateModal}
              onRename={openRenameModal}
              onDelete={handleDeleteNode}
            />
          </div>
        </div>

        {/* Jobb Oldal: Szerkesztő Felület */}
        <div className="flex-1 flex flex-col min-w-0 overflow-hidden">
          {/* Fülek sávja (Open Tabs) */}
          <div className="h-12 border-b border-white/[0.06] flex items-end px-2 gap-1 overflow-x-auto scrollbar-none flex-shrink-0">
            {openFiles.map((fileId) => {
              const fileNode = findNode(treeData, fileId);
              if (!fileNode) return null;
              const isActive = fileId === activeFileId;

              return (
                <div
                  key={fileId}
                  onClick={() => setActiveFileId(fileId)}
                  className={`h-10 flex items-center gap-2 px-3 rounded-t-xl text-[13px] cursor-pointer transition flex-shrink-0 border-t-2 ${
                    isActive
                      ? 'bg-surface-1/70 text-fg font-semibold border-accent-cyan'
                      : 'text-fg-muted font-medium hover:text-fg border-transparent'
                  }`}
                >
                  <CodeFileIcon filename={fileNode.name} />
                  <span className="truncate max-w-[160px]">{fileNode.name}</span>
                  <button
                    type="button"
                    onClick={(e) => handleCloseTab(fileId, e)}
                    title="Fül bezárása"
                    aria-label={`${fileNode.name} bezárása`}
                    className="p-0.5 rounded hover:bg-surface-3 text-fg-muted hover:text-fg"
                  >
                    <X className="w-3.5 h-3.5" />
                  </button>
                </div>
              );
            })}
          </div>

          {/* Kódszerkesztő Törzs */}
          {activeFileNode ? (
            <div className="flex-1 flex flex-col min-h-0 relative">
              <div className="flex-1 flex min-h-0 overflow-hidden relative font-mono text-sm">
                {/* Aktív sor kiemelés (a görgetéssel együtt mozog) */}
                <div className="absolute inset-0 overflow-hidden pointer-events-none">
                  <div
                    ref={lineHighlightRef}
                    className="absolute left-0 right-0 bg-accent-blue/[0.07] border-y border-accent-blue/10"
                    style={{ top: CODE_PAD + (caret.line - 1) * LINE_HEIGHT, height: LINE_HEIGHT }}
                  />
                </div>

                {/* Sorszámok oszlopa */}
                <div
                  ref={lineNumbersRef}
                  className="w-14 py-3 text-right pr-4 text-fg-faint select-none overflow-hidden leading-6 relative"
                >
                  {Array.from({ length: lineCount }, (_, i) => (
                    <div key={i + 1} className={i + 1 === caret.line ? 'text-fg' : undefined}>{i + 1}</div>
                  ))}
                </div>

                {/* Kódréteg és Textarea réteg szinkronban */}
                <div className="flex-1 relative overflow-hidden">
                  {/* Szintaxis kiemelt háttérréteg */}
                  <pre
                    ref={preRef}
                    aria-hidden="true"
                    className="absolute inset-0 m-0 p-3 overflow-hidden pointer-events-none leading-6 whitespace-pre font-mono !bg-transparent"
                    dangerouslySetInnerHTML={{ __html: highlightedCode + '<br/>' }}
                  />

                  {/* Interaktív láthatatlan szövegbeviteli mező pontosan rajta */}
                  <textarea
                    ref={textareaRef}
                    value={activeFileNode.content || ''}
                    onChange={handleCodeChange}
                    onKeyDown={handleKeyDown}
                    onScroll={handleScroll}
                    onSelect={updateCaret}
                    spellCheck="false"
                    autoCapitalize="off"
                    autoComplete="off"
                    autoCorrect="off"
                    aria-label={`${activeFileNode.name} szerkesztése`}
                    className="absolute inset-0 w-full h-full m-0 p-3 bg-transparent text-transparent caret-fg outline-none resize-none leading-6 whitespace-pre font-mono selection:bg-accent-blue/40 overflow-auto"
                  />
                </div>
              </div>

              {/* Alsó Státusz Sáv */}
              <div className="h-8 bg-surface-1/40 border-t border-white/[0.06] px-4 flex items-center justify-between gap-4 text-xs text-fg-muted flex-shrink-0 select-none overflow-x-auto scrollbar-none whitespace-nowrap [&>*]:flex-shrink-0">
                <div className="flex items-center gap-4">
                  <span className="flex items-center gap-1.5 text-online font-semibold">
                    <span className="w-1.5 h-1.5 rounded-full bg-online" />
                    Valós idejű szinkronizáció aktív
                  </span>
                  <span className="text-fg-faint">Kód futtatás letiltva</span>
                </div>

                <div className="flex items-center gap-4">
                  <span>Ln {caret.line}, Col {caret.col}</span>
                  <span>UTF-8</span>
                  <span>Nyelv: <strong className="text-fg capitalize">{getLanguageFromFilename(activeFileNode.name)}</strong></span>
                </div>
              </div>
            </div>
          ) : (
            /* Üres állapot */
            <div className="flex-1 flex flex-col items-center justify-center p-8 text-center select-none">
              <div className="w-16 h-16 rounded-2xl bg-accent-blue/15 border border-accent-blue/40 flex items-center justify-center text-accent-blue mb-3">
                <Code2 className="w-8 h-8" />
              </div>
              <h3 className="text-lg font-bold text-fg mb-1">
                Közös Kód Editor
              </h3>
              <p className="text-xs text-fg-muted max-w-sm mb-4">
                Válassz ki egy fájlt a bal oldali fájlfából a szerkesztéshez, vagy hozz létre egy újat a <strong>+</strong> gombokkal!
              </p>
              <Button
                onClick={() => {
                  setCreateModal({ isOpen: true, type: 'file', parentId: 'root' });
                  setModalInput('uj_script.js');
                }}
              >
                <FilePlus className="w-4 h-4" />
                <span>Új Fájl Létrehozása</span>
              </Button>
            </div>
          )}
        </div>
      </div>

      {/* Létrehozási Modal (Fájl vagy Mappa) */}
      {createModal.isOpen && (
        <CodeNodeNameModal
          title={<>Új {createModal.type === 'folder' ? 'Mappa' : 'Fájl'} Létrehozása</>}
          description={createModal.type === 'folder'
            ? 'Add meg a létrehozandó mappa nevét (pl. utils, components).'
            : 'Add meg a fájl nevét kiterjesztéssel (pl. app.js, script.py, style.css).'}
          value={modalInput}
          onChange={setModalInput}
          placeholder={createModal.type === 'folder' ? 'Mappa neve...' : 'fajlnev.js'}
          submitLabel="Létrehozás"
          onSubmit={handleCreateSubmit}
          onCancel={() => setCreateModal({ isOpen: false, type: 'file', parentId: 'root' })}
        />
      )}

      {/* Átnevezési Modal */}
      {renameModal.isOpen && (
        <CodeNodeNameModal
          title="Elem Átnevezése"
          value={modalInput}
          onChange={setModalInput}
          submitLabel="Mentés"
          onSubmit={handleRenameSubmit}
          onCancel={() => setRenameModal({ isOpen: false, nodeId: null, currentName: '' })}
        />
      )}
    </div>
  );
}
