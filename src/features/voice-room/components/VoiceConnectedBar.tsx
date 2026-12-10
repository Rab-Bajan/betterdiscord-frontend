import React from 'react';
import { Activity, PhoneOff, Monitor, MonitorOff } from 'lucide-react';

interface VoiceConnectedBarProps {
  channelName: string | undefined;
  onDisconnect: () => void;
  onOpenVoiceView: () => void;
  isScreenSharing: boolean;
  onToggleScreenShare: () => void;
}

export default function VoiceConnectedBar({
  channelName,
  onDisconnect,
  onOpenVoiceView,
  isScreenSharing,
  onToggleScreenShare
}: VoiceConnectedBarProps) {
  if (!channelName) return null;

  return (
    <div className="mx-2 my-2 p-2 flex items-center justify-between gap-1 text-xs select-none rounded-2xl bg-online/10 border border-online/30 backdrop-blur-xl">
      <div
        onClick={onOpenVoiceView}
        className="flex items-center gap-2 cursor-pointer group flex-1 min-w-0"
        title="Hang szoba megnyitása"
      >
        <Activity className="w-5 h-5 flex-shrink-0 text-online animate-pulse" />
        <div className="min-w-0 flex-1 leading-tight">
          <div className="font-semibold truncate text-online group-hover:underline">Hang csatlakoztatva</div>
          <div className="text-[11px] truncate text-fg-muted" title={channelName}>{channelName}</div>
        </div>
      </div>

      <div className="flex items-center gap-1 flex-shrink-0">
        <button
          onClick={onToggleScreenShare}
          title={isScreenSharing ? 'Képernyőmegosztás leállítása' : 'Képernyő megosztása'}
          className={`w-8 h-8 rounded-xl flex items-center justify-center transition ${isScreenSharing ? 'bg-accent-grad text-on-accent' : 'text-fg-muted hover:bg-accent-blue/15 hover:text-fg'}`}
        >
          {isScreenSharing ? <MonitorOff className="w-4 h-4" /> : <Monitor className="w-4 h-4" />}
        </button>
        <button
          onClick={onDisconnect}
          title="Kapcsolat bontása (Kilépés a hangból)"
          className="w-8 h-8 rounded-xl flex items-center justify-center transition bg-danger/15 border border-danger/40 text-danger hover:bg-danger/25"
        >
          <PhoneOff className="w-4 h-4" />
        </button>
      </div>
    </div>
  );
}
