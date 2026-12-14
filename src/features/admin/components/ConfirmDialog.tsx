import React, { useState, type ReactNode } from 'react';
import { Button, GlassPanel } from '../../../shared/ui/controls';
import { inputCls, inputStyle } from './adminStyles';

interface ConfirmDialogProps {
  title: string;
  message?: ReactNode;
  confirmLabel: string;
  danger?: boolean;
  /** Show the optional reason field (≤ 200 characters). */
  withReason?: boolean;
  confirmDisabled?: boolean;
  children?: ReactNode;
  /** Resolves to an error text to show, or null when done. */
  onConfirm: (reason: string) => Promise<string | null>;
  onCancel: () => void;
}

// Megerősítő ablak az admin műveletekhez, opcionális indokkal; a szerver hibáját az ablakban mutatja.
export default function ConfirmDialog({ title, message, confirmLabel, danger, withReason, confirmDisabled, children, onConfirm, onCancel }: ConfirmDialogProps) {
  const [reason, setReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const confirm = async () => {
    setBusy(true);
    const err = await onConfirm(reason.trim());
    setBusy(false);
    if (err !== null) setError(err);
  };

  return (
    <div className="fixed inset-0 z-[75] flex items-end sm:items-center justify-center p-3 bg-black/60 backdrop-blur-sm pb-safe"
      onClick={(e) => { e.stopPropagation(); onCancel(); }}>
      <GlassPanel role="dialog" aria-modal="true" aria-label={title} className="w-full max-w-md p-5 space-y-3 bg-surface-1/95" onClick={(e) => e.stopPropagation()}>
        <h3 className="text-base font-bold text-fg">{title}</h3>
        {message && <div className="text-sm text-fg-muted">{message}</div>}
        {children}
        {withReason && (
          <label className="block text-[11px] text-fg-muted">Indok (nem kötelező)
            <input className={`${inputCls} mt-1`} style={inputStyle} maxLength={200} value={reason} onChange={(e) => setReason(e.target.value)} />
          </label>
        )}
        {error && <div role="alert" className="text-xs text-danger">{error}</div>}
        <div className="flex gap-2 justify-end pt-1">
          <Button kind="glass" onClick={onCancel}>Mégse</Button>
          <Button kind={danger ? 'danger' : 'primary'} disabled={busy || confirmDisabled} onClick={() => { void confirm(); }}>{confirmLabel}</Button>
        </div>
      </GlassPanel>
    </div>
  );
}
