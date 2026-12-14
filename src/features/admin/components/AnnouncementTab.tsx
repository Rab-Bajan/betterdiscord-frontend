import React, { useState } from 'react';
import { Megaphone, AlertTriangle, Send } from 'lucide-react';
import { Button, Segmented } from '../../../shared/ui/controls';
import type { AdminClient } from '../lib/AdminClient';
import ConfirmDialog from './ConfirmDialog';
import { card, inputCls, inputStyle, type AdminMessage } from './adminStyles';

const MAX = 500;
const LEVELS = [{ value: 'info', label: 'Információ' }, { value: 'warn', label: 'Figyelmeztetés' }] as const;

// Közlemény: sáv minden online felhasználónál, amíg be nem zárja
export default function AnnouncementTab({ admin }: { admin: AdminClient }) {
  const [text, setText] = useState('');
  const [level, setLevel] = useState<'info' | 'warn'>('info');
  const [confirming, setConfirming] = useState(false);
  const [msg, setMsg] = useState<AdminMessage>({ text: '', ok: true });
  const trimmed = text.trim();

  const send = async (): Promise<string | null> => {
    const res = await admin.announce(trimmed, level);
    if (!res.ok) return res.error;
    setConfirming(false);
    setText('');
    setMsg({ ok: true, text: 'Közlemény elküldve minden online felhasználónak.' });
    return null;
  };

  return (
    <div className="space-y-3">
      <p className="text-xs text-fg-muted">Csak az éppen online felhasználók kapják meg. Nem mentődik el, de a naplóban megmarad.</p>
      <Segmented label="Szint" options={LEVELS} value={level} onChange={setLevel} />
      <textarea className={`${inputCls} min-h-[120px] resize-y`} style={inputStyle} maxLength={MAX} placeholder="A közlemény szövege…" aria-label="Közlemény szövege"
        value={text} onChange={(e) => setText(e.target.value)} />
      <div className="flex items-center justify-between gap-2">
        <span className="text-[11px] tabular-nums text-fg-muted">{text.length}/{MAX}</span>
        <Button disabled={!trimmed} onClick={() => { setMsg({ text: '', ok: true }); setConfirming(true); }}><Send className="w-4 h-4" />Küldés</Button>
      </div>
      {trimmed && (
        <div className="space-y-1">
          <div className="text-[11px] font-semibold uppercase tracking-wider text-fg-faint">Előnézet</div>
          <div className={`flex items-start gap-3 px-4 py-3 rounded-2xl border ${level === 'warn' ? 'bg-warn/15 border-warn/40' : 'border-glow/40'}`} style={level === 'warn' ? undefined : card}>
            {level === 'warn' ? <AlertTriangle className="w-5 h-5 shrink-0 text-warn" /> : <Megaphone className="w-5 h-5 shrink-0 text-accent-cyan" />}
            <div className="text-sm text-fg whitespace-pre-wrap break-words min-w-0">{trimmed}</div>
          </div>
        </div>
      )}
      {msg.text && <div className={`text-xs ${msg.ok ? 'text-online' : 'text-danger'}`}>{msg.text}</div>}
      {confirming && (
        <ConfirmDialog title="Közlemény küldése" message="Minden online felhasználónál azonnal megjelenik. 30 másodpercenként egy küldhető."
          confirmLabel="Küldés" onConfirm={send} onCancel={() => setConfirming(false)} />
      )}
    </div>
  );
}
