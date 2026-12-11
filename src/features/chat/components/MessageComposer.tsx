import React, { useLayoutEffect, useRef, useState, type FormEvent, type KeyboardEvent } from 'react';
import { Send, Smile, Plus, X, Loader2, Paperclip } from 'lucide-react';
import type { Attachment } from '../../../shared/types';
import type { CallPartner } from '../../call/types';
import { hasMarkup } from '../lib/messageMarkup';
import { formatFileSize } from '../lib/fileDisplay';
import type { AttachmentUpload } from '../hooks/useAttachmentUpload';
import type { TextChannel } from '../types';
import MessageContent from './MessageContent';
import FormatToolbar, { runFormatShortcut } from './FormatToolbar';
import FileIcon from './FileIcon';
import { useMuteLabel } from '../../admin/lib/muteState';

const QUICK_EMOJIS = ['👋', '🔥', '😂', '🎉', '❤️', '🎮', '👍'];

interface MessageComposerProps {
  channel: TextChannel | null | undefined;
  isDm: boolean;
  dmPartner: CallPartner | null;
  upload: AttachmentUpload;
  onSendMessage: (text: string, attachments: Attachment[]) => void;
}

// Üzenetíró sáv: formázás, előnézet, emojik, csatolmányok és küldés
export default function MessageComposer({ channel, isDm, dmPartner, upload, onSendMessage }: MessageComposerProps) {
  const [inputText, setInputText] = useState('');
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [showPreview, setShowPreview] = useState(true);
  const [showFormat, setShowFormat] = useState(false);
  const inputRef = useRef<HTMLTextAreaElement>(null);
  // Némítás csak a csatornákra vonatkozik (a szerver csak a chat:message-t dobja el), a DM-ekre nem
  const mutedText = useMuteLabel();
  const muted = !isDm && !!mutedText;

  // A szövegmező a tartalmával együtt nő, egy határig
  useLayoutEffect(() => {
    const textarea = inputRef.current;
    if (!textarea) return;
    textarea.style.height = 'auto';
    textarea.style.height = `${Math.min(textarea.scrollHeight, 200)}px`;
  }, [inputText]);

  // Üzenet elküldése
  const handleSubmit = (e: FormEvent | KeyboardEvent) => {
    e.preventDefault();
    if (!inputText.trim() && upload.pendingAttachments.length === 0) return;
    if (upload.isUploading || muted) return;

    onSendMessage(inputText.trim(), upload.pendingAttachments);
    setInputText('');
    upload.clearAttachments();
    setShowEmojiPicker(false);
  };

  const handleKeyDown = (e: KeyboardEvent<HTMLTextAreaElement>) => {
    if ((e.ctrlKey || e.metaKey) && !e.altKey && !e.shiftKey && runFormatShortcut(e.key, e.currentTarget, inputText, setInputText)) {
      e.preventDefault();
      return;
    }

    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) {
      // Nyitott kódblokkon belül az Enter új sort kezd
      const beforeCaret = inputText.slice(0, e.currentTarget.selectionStart);
      if ((beforeCaret.match(/```/g) || []).length % 2 === 1) return;
      e.preventDefault();
      handleSubmit(e);
    }
  };

  const addEmoji = (emoji: string) => {
    setInputText((prev) => prev + emoji);
  };

  return (
    <>
      {/* Quick emoji drawer */}
      {showEmojiPicker && (
        <div className="absolute bottom-20 right-2 sm:right-6 max-w-[calc(100%-1rem)] overflow-x-auto scrollbar-none rounded-2xl p-2 shadow-2xl flex gap-1 sm:gap-1.5 z-20 bg-surface-1/90 backdrop-blur-xl border border-white/[0.08]">
          {QUICK_EMOJIS.map((emoji) => (
            <button
              key={emoji}
              type="button"
              onClick={() => addEmoji(emoji)}
              className="text-xl p-2 rounded-xl transition transform hover:scale-125 flex-shrink-0"
              onMouseOver={e => e.currentTarget.style.background = 'rgb(var(--accent-blue)/0.15)'}
              onMouseOut={e => e.currentTarget.style.background = 'transparent'}
            >
              {emoji}
            </button>
          ))}
        </div>
      )}

      {/* Bottom Message Input Bar */}
      <div className="px-3 pb-2 pt-1 sm:px-5 sm:pb-5 pb-safe flex-shrink-0 w-full min-w-0">
        {/* KÜLDÉS ELŐTTI CSATOLMÁNYOK SÁVJA */}
        {upload.pendingAttachments.length > 0 && (
          <div className="rounded-t-2xl px-4 py-2 flex items-center gap-2 overflow-x-auto" style={{ background: 'rgb(var(--surface-1))', borderTop: '1px solid rgb(var(--accent-blue)/0.2)', borderLeft: '1px solid rgb(var(--accent-blue)/0.2)', borderRight: '1px solid rgb(var(--accent-blue)/0.2)' }}>
            {upload.pendingAttachments.map((att) => (
              <div
                key={att.id}
                className="flex items-center gap-2 px-3 py-1.5 rounded-xl text-xs flex-shrink-0 relative group"
                style={{ background: 'rgb(var(--surface-2))', color: 'rgb(var(--text-primary))', border: '1px solid rgb(var(--accent-blue)/0.2)' }}
              >
                <FileIcon mimeType={att.mimeType} filename={att.originalName} />
                <span className="max-w-[140px] truncate font-medium">{att.originalName}</span>
                <span className="text-[10px] font-mono" style={{ color: 'rgb(var(--text-muted))' }}>({formatFileSize(att.size)})</span>
                <button
                  type="button"
                  onClick={() => upload.removeAttachment(att.id)}
                  title="Csatolmány törlése"
                  className="w-4 h-4 rounded-full flex items-center justify-center transition ml-1"
                  style={{ background: 'rgb(var(--status-danger)/0.2)', color: 'rgb(var(--status-danger))' }}
                >
                  <X className="w-3 h-3" />
                </button>
              </div>
            ))}
          </div>
        )}

        {/* Feltöltési állapot jelző */}
        {upload.isUploading && (
          <div className="rounded-t-2xl px-4 py-2 text-xs flex items-center gap-2 animate-pulse" style={{ background: 'rgb(var(--accent-blue)/0.15)', color: 'rgb(var(--accent-blue))', border: '1px solid rgb(var(--accent-blue)/0.3)' }}>
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
            <span>Fájl(ok) feltöltése folyamatban a szerverre...</span>
          </div>
        )}

        {muted && (
          <div role="status" className="mb-2 px-3 py-2 rounded-xl text-xs font-medium text-warn bg-warn/10 border border-warn/30">{mutedText}</div>
        )}

        {showPreview && hasMarkup(inputText) && (
          <div
            className="px-4 py-2 mb-2 rounded-2xl max-h-40 overflow-y-auto"
            style={{ background: 'rgb(var(--bg-base))', border: '1px solid rgb(var(--accent-blue)/0.15)', color: 'rgb(var(--text-primary))' }}
          >
            <div className="text-[10px] font-bold uppercase tracking-wider mb-1" style={{ color: 'rgb(var(--text-muted))' }}>Előnézet</div>
            <MessageContent text={inputText} className="text-sm" />
          </div>
        )}

        <form
          onSubmit={handleSubmit}
          className={`flex items-end gap-2 min-w-0 md:px-2.5 md:py-2.5 md:backdrop-blur-xl md:border md:bg-[rgb(var(--surface-1)/0.55)] md:border-[rgb(var(--border-glow)/0.35)] md:focus-within:shadow-[0_0_0_1px_rgb(var(--accent-blue)/0.5),0_8px_30px_-10px_rgb(var(--accent-blue)/0.5)] transition-all ${
            upload.pendingAttachments.length > 0 || upload.isUploading ? 'md:rounded-b-2xl' : 'md:rounded-2xl'
          }`}
        >
          {/* Rejtett fájlválasztó input */}
          <input
            ref={upload.fileInputRef}
            type="file"
            multiple
            onChange={(e) => { void upload.uploadFiles(e.target.files); }}
            className="hidden"
          />

          {/* Formázó eszköztár ki/be */}
          <button
            type="button"
            onClick={() => setShowFormat((v) => !v)}
            title={showFormat ? 'Formázás elrejtése' : 'Formázás és előnézet'}
            aria-label="Formázó eszköztár"
            aria-expanded={showFormat}
            className={`w-11 h-11 md:w-10 md:h-10 rounded-xl md:rounded-full flex items-center justify-center transition flex-shrink-0 border ${
              showFormat ? 'bg-accent-blue/20 text-accent-ice border-accent-blue/40' : 'bg-surface-2/70 text-fg border-white/[0.08] hover:bg-surface-3'
            }`}
          >
            <Plus className={`w-5 h-5 transition-transform ${showFormat ? 'rotate-45' : ''}`} />
          </button>

          <div className="flex-1 min-w-0 flex flex-col gap-1.5 max-md:rounded-2xl max-md:px-2 max-md:py-1 max-md:border max-md:bg-[rgb(var(--surface-1)/0.7)] max-md:border-[rgb(var(--border-glow)/0.35)] max-md:backdrop-blur-xl max-md:focus-within:border-[rgb(var(--accent-blue)/0.6)]">
            {showFormat && (
              <FormatToolbar
                textareaRef={inputRef}
                value={inputText}
                onChange={setInputText}
                showPreview={showPreview}
                onTogglePreview={() => setShowPreview((v) => !v)}
              />
            )}

            <div className="flex items-end gap-1 min-w-0">
              <textarea
                ref={inputRef}
                rows={1}
                value={inputText}
                onChange={(e) => setInputText(e.target.value)}
                onKeyDown={handleKeyDown}
                disabled={muted}
                placeholder={
                  muted
                    ? 'Némítva'
                    : upload.pendingAttachments.length > 0
                    ? 'Írj megjegyzést a csatolt fájlhoz (vagy Enter a küldéshez)...'
                    : isDm && dmPartner
                    ? `Privát üzenet neki: @${dmPartner.username}`
                    : `Üzenet a #${channel ? channel.name : 'csatorna'} csatornába`
                }
                className="flex-1 bg-transparent outline-none text-[15px] min-w-0 resize-none py-2.5 px-1.5 leading-5 select-text text-fg disabled:cursor-not-allowed placeholder:text-fg-faint placeholder:whitespace-nowrap placeholder:overflow-hidden placeholder:text-ellipsis"
              />

              <button
                type="button"
                onClick={() => upload.fileInputRef.current?.click()}
                title="Fájl csatolása (vagy húzd ide a fájlokat az ablakba)"
                aria-label="Fájl csatolása"
                className="w-10 h-10 rounded-xl flex items-center justify-center transition flex-shrink-0 text-fg-muted hover:text-fg"
              >
                <Paperclip className="w-5 h-5" />
              </button>

              <button
                type="button"
                onClick={() => setShowEmojiPicker(!showEmojiPicker)}
                title="Emoji hozzáadása"
                aria-label="Emoji hozzáadása"
                className="w-10 h-10 rounded-xl flex items-center justify-center transition flex-shrink-0 text-fg-muted hover:text-warn"
              >
                <Smile className="w-5 h-5" />
              </button>

              <button
                type="submit"
                disabled={(!inputText.trim() && upload.pendingAttachments.length === 0) || upload.isUploading || muted}
                title="Üzenet küldése (Enter)"
                aria-label="Üzenet küldése"
                className="w-10 h-10 rounded-full md:rounded-xl text-on-accent flex items-center justify-center transition flex-shrink-0 disabled:opacity-50 bg-accent-grad shadow-[0_6px_20px_-6px_rgb(var(--accent-blue)/0.6)]"
              >
                <Send className="w-[18px] h-[18px]" />
              </button>
            </div>
          </div>
        </form>
      </div>
    </>
  );
}
