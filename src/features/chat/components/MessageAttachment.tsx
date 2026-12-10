import React from 'react';
import { Download, Volume2, Paperclip } from 'lucide-react';
import type { Attachment } from '../../../shared/types';
import { formatFileSize } from '../lib/fileDisplay';
import FileIcon from './FileIcon';

interface MessageAttachmentProps {
  att: Attachment;
  onOpenImage: (image: Attachment) => void;
}

// Csatolt fájl egy üzenetben: kép (nagyítható), videó, hang vagy letölthető fájl
export default function MessageAttachment({ att, onOpenImage }: MessageAttachmentProps) {
  const isImg =
     att.mimeType?.startsWith('image/') ||
    ['png', 'jpg', 'jpeg', 'gif', 'webp'].includes(
      att.originalName?.split('.').pop()?.toLowerCase() || ''
    );
  const isVid = att.mimeType?.startsWith('video/');
  const isAud = att.mimeType?.startsWith('audio/');

  if (isImg) {
    return (
      <div className="relative group/att inline-flex flex-col max-w-full sm:max-w-sm rounded-2xl overflow-hidden bg-surface-1/70 border border-white/[0.08] shadow-xl">
        <img
          src={att.url}
          alt={att.originalName}
          onClick={() => onOpenImage(att)}
          className="max-h-72 w-full object-cover cursor-zoom-in hover:brightness-105 transition bg-void"
          loading="lazy"
        />
        <div className="absolute top-2 right-2 flex items-center gap-1.5 opacity-100 sm:opacity-0 sm:group-hover/att:opacity-100 transition">
          <a
            href={att.downloadUrl || att.url}
            download={att.originalName}
            title="Kép letöltése"
            className="p-1.5 rounded-xl text-fg text-xs font-semibold shadow-md transition flex items-center gap-1"
            style={{ background: 'rgb(var(--bg-void)/0.85)', border: '1px solid rgb(var(--accent-blue)/0.2)' }}
          >
            <Download className="w-3.5 h-3.5" />
          </a>
        </div>
        <div className="flex items-center gap-2 px-3 py-2 text-xs text-fg-muted min-w-0 max-md:hidden">
          <Paperclip className="w-3.5 h-3.5 flex-shrink-0" />
          <span className="truncate">{att.originalName}</span>
          <span className="flex-shrink-0">· {formatFileSize(att.size)}</span>
        </div>
      </div>
    );
  }

  if (isVid) {
    return (
      <div className="rounded-xl overflow-hidden max-w-md w-full shadow-xl" style={{ background: 'rgb(var(--bg-base))', border: '1px solid rgb(var(--accent-blue)/0.2)' }}>
        <video src={att.url} controls className="max-h-72 w-full" />
        <div className="p-2.5 flex items-center justify-between text-xs" style={{ background: 'rgb(var(--surface-1))', color: 'rgb(var(--text-muted))' }}>
          <span className="truncate">{att.originalName}</span>
          <a
            href={att.downloadUrl || att.url}
            download={att.originalName}
            className="hover:underline flex items-center gap-1 font-semibold"
            style={{ color: 'rgb(var(--accent-blue))' }}
          >
            <Download className="w-3.5 h-3.5" /> Letöltés
          </a>
        </div>
      </div>
    );
  }

  if (isAud) {
    return (
      <div className="p-3 rounded-xl max-w-md w-full space-y-2 shadow-xl" style={{ background: 'rgb(var(--surface-1))', border: '1px solid rgb(var(--accent-blue)/0.2)' }}>
        <div className="flex items-center justify-between text-xs" style={{ color: 'rgb(var(--text-primary))' }}>
          <span className="truncate min-w-0 font-semibold flex items-center gap-1.5">
            <Volume2 className="w-4 h-4 text-online" />
            {att.originalName}
          </span>
          <a
            href={att.downloadUrl || att.url}
            download={att.originalName}
            className="hover:underline flex items-center gap-1 font-semibold"
            style={{ color: 'rgb(var(--accent-blue))' }}
          >
            <Download className="w-3.5 h-3.5" />
          </a>
        </div>
        <audio src={att.url} controls className="w-full h-8" />
      </div>
    );
  }

  // Egyéb fájl (Dokumentum, Zip, Kód stb.)
  return (
    <div
     
      className="flex items-center justify-between gap-2 p-3 rounded-2xl transition group/file max-w-md w-full backdrop-blur-xl"
      style={{ background: 'rgb(var(--surface-1)/0.55)', border: '1px solid rgb(255 255 255/0.08)' }}
    >
      <div className="flex items-center gap-3 min-w-0 pr-2">
        <div className="w-10 h-10 rounded-xl flex items-center justify-center flex-shrink-0" style={{ background: 'rgb(var(--surface-2))' }}>
          <FileIcon mimeType={att.mimeType} filename={att.originalName} />
        </div>
        <div className="min-w-0">
          <div className="text-sm font-semibold truncate transition" style={{ color: 'rgb(var(--text-primary))' }}>
            {att.originalName}
          </div>
          <div className="text-xs" style={{ color: 'rgb(var(--text-muted))' }}>
            {formatFileSize(att.size)}
          </div>
        </div>
      </div>

      <a
        href={att.downloadUrl || att.url}
        download={att.originalName}
        title={`Letöltés: ${att.originalName}`}
        className="flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold shadow transition flex-shrink-0 text-fg hover:text-on-accent"
        style={{ background: 'rgb(var(--surface-2))', border: '1px solid rgb(var(--accent-blue)/0.2)' }}
        onMouseOver={e => e.currentTarget.style.background = 'rgb(var(--accent-blue))'}
        onMouseOut={e => e.currentTarget.style.background = 'rgb(var(--surface-2))'}
      >
        <Download className="w-4 h-4" />
        <span>Letöltés</span>
      </a>
    </div>
  );
}
