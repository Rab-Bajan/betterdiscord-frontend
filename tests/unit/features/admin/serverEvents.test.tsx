// @vitest-environment jsdom
// Server → client admin events: role update (useAuth), message deletion (useServerData), and the notices.
import { describe, it, expect, afterEach, vi } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import { useAuth, type AuthApi } from '../../../../src/features/auth/hooks/useAuth';
import { useServerData, type ServerData } from '../../../../src/features/chat/hooks/useServerData';
import ServerNotices from '../../../../src/features/admin/components/ServerNotices';
import { formatRemaining, muteLabel, setMutedUntil, useMuteLabel } from '../../../../src/features/admin/lib/muteState';
import { fakeAdminSocket } from './fakeAdminSocket';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
let root: Root | null = null;
const mount = (el: React.ReactElement): void => {
  const div = document.createElement('div');
  document.body.appendChild(div);
  root = createRoot(div);
  act(() => root?.render(el));
};
afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
  setMutedUntil(null);
  vi.useRealTimers();
});

describe('useAuth: user:role-updated', () => {
  it('updates isAdmin live', () => {
    const { socket, fire } = fakeAdminSocket();
    let api: AuthApi | null = null;
    const Probe = () => { api = useAuth(socket); return null; };
    mount(<Probe />);
    act(() => fire('auth:success', { user: { id: 's1', username: 'Anna', isAdmin: false } }));
    act(() => fire('user:role-updated', { isAdmin: true }));
    expect(api!.currentUser?.isAdmin).toBe(true);
    act(() => fire('user:role-updated', { isAdmin: 'yes' }));
    expect(api!.currentUser?.isAdmin).toBe(true);
    act(() => fire('user:role-updated', { isAdmin: false }));
    expect(api!.currentUser).toMatchObject({ username: 'Anna', isAdmin: false });
  });
});

describe('useServerData: chat:messages-deleted', () => {
  it('removes the ids from that channel only', () => {
    const { socket, fire } = fakeAdminSocket();
    let data: ServerData | null = null;
    const Probe = () => { data = useServerData(socket, { current: null }); return null; };
    mount(<Probe />);
    act(() => fire('init:data', { channelMessages: { altalanos: [{ id: 'm1' }, { id: 'm2' }, { id: 'm3' }], gaming: [{ id: 'm1' }] } }));
    act(() => fire('chat:messages-deleted', { channelId: 'altalanos', ids: ['m1', 'm3', 7] }));
    expect(data!.messages.altalanos!.map((m) => m.id)).toEqual(['m2']);
    expect(data!.messages.gaming!.map((m) => m.id)).toEqual(['m1']);
  });
});

describe('ServerNotices', () => {
  it('shows an announcement banner until dismissed', () => {
    const { socket, fire } = fakeAdminSocket();
    mount(<ServerNotices socket={socket} />);
    act(() => fire('server:announcement', { id: 'a1', text: 'Karbantartás 22:00-kor', level: 'warn', by: 'Owner', at: Date.now() }));
    act(() => fire('server:announcement', { id: 'a1', text: 'Karbantartás 22:00-kor', level: 'warn', by: 'Owner', at: Date.now() }));
    expect(document.querySelectorAll('[role=status]')).toHaveLength(1);
    expect(document.body.textContent).toContain('Karbantartás 22:00-kor');
    act(() => (document.querySelector('[aria-label="Közlemény bezárása"]') as HTMLButtonElement).click());
    expect(document.body.textContent).not.toContain('Karbantartás');
  });

  it('shows the terminated modal and drops the saved token', () => {
    localStorage.setItem('sharkvoic_token', 'tok');
    const { socket, fire } = fakeAdminSocket();
    mount(<ServerNotices socket={socket} />);
    act(() => fire('session:terminated', { reason: 'ban', message: 'spam', by: 'Owner' }));
    expect(document.querySelector('[role=alertdialog]')?.textContent).toContain('Ki lettél tiltva');
    expect(document.body.textContent).toContain('Indok: „spam”');
    expect(document.body.textContent).toContain('Újracsatlakozás');
    expect(localStorage.getItem('sharkvoic_token')).toBeNull();
  });

  it('shows the muted toast and feeds the composer label', () => {
    const { socket, fire } = fakeAdminSocket();
    let label: string | null = null;
    const Probe = () => { label = useMuteLabel(); return null; };
    mount(<><ServerNotices socket={socket} /><Probe /></>);
    act(() => fire('moderation:muted', { until: Date.now() + 5 * 60_000, reason: 'flood' }));
    expect(document.body.textContent).toContain('Le vagy némítva eddig:');
    expect(label).toMatch(/^Le vagy némítva még 5 perc/);
    act(() => fire('moderation:muted', { until: null, reason: null }));
    expect(document.body.textContent).toContain('A némításod feloldva.');
    expect(label).toBeNull();
  });
});

describe('muteState', () => {
  it('formats the remaining time and expires by itself', () => {
    expect(formatRemaining(30_000)).toBe('1 perc');
    expect(formatRemaining(65 * 60_000)).toBe('1 óra 5 perc');
    expect(formatRemaining(26 * 3600_000)).toBe('1 nap 2 óra');
    expect(muteLabel(1000, 2000)).toBeNull();
    vi.useFakeTimers();
    let label: string | null = null;
    const Probe = () => { label = useMuteLabel(); return null; };
    mount(<Probe />);
    act(() => setMutedUntil(Date.now() + 20_000));
    expect(label).not.toBeNull();
    act(() => { vi.advanceTimersByTime(30_000); });
    expect(label).toBeNull();
  });
});
