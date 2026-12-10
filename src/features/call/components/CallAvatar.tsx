import React from 'react';
import Avatar from '../../../shared/ui/Avatar';
import type { CallPeer } from '../types';

interface CallAvatarProps {
  peer: CallPeer;
  size?: number;
  rings?: boolean;
  level?: number;
  speaking?: boolean;
}

// Profilkép gyűrűkkel: csörgéskor táguló hullámok, beszédkor a hangszinthez igazodó ragyogás.
export default function CallAvatar({ peer, size = 112, rings = false, level = 0, speaking = false }: CallAvatarProps) {
  const glow = Math.min(1, level * 1.4);
  return (
    <div className="relative flex items-center justify-center flex-shrink-0" style={{ width: size, height: size }}>
      {rings && [0, 0.7, 1.4].map((d) => (
        <span
          key={d}
          className="call-ring absolute inset-0 rounded-full"
          style={{ border: '2px solid rgb(var(--accent-blue)/0.55)', animationDelay: `${d}s` }}
        />
      ))}
      <Avatar
        user={peer}
        size={size}
        className="relative rounded-full transition-shadow duration-100"
        style={{
          boxShadow: speaking || glow > 0.08
            ? `0 0 0 3px rgb(var(--accent-cyan) / ${0.55 + glow * 0.4}), 0 0 ${18 + glow * 46}px ${4 + glow * 14}px rgb(var(--accent-cyan) / ${0.2 + glow * 0.35})`
            : '0 0 0 3px rgb(var(--accent-blue)/0.35), 0 12px 40px rgb(var(--bg-void)/0.5)'
        }}
      />
    </div>
  );
}
