// @vitest-environment jsdom
// The admin panel against fakeAdminSocket: every tab renders, and the rank rules hide or disable actions.
import { describe, it, expect, afterEach } from 'vitest';
import React, { act } from 'react';
import { createRoot, type Root } from 'react-dom/client';
import AdminPanel from '../../../../src/features/admin/components/AdminPanel';
import { fakeAdminSocket } from './fakeAdminSocket';

Reflect.set(globalThis, 'IS_REACT_ACT_ENVIRONMENT', true);
let root: Root | null = null;
const settle = () => act(async () => { await new Promise((r) => setTimeout(r, 300)); });
async function mount(socket: ReturnType<typeof fakeAdminSocket>['socket']) {
  const div = document.createElement('div');
  document.body.appendChild(div);
  root = createRoot(div);
  act(() => root?.render(<AdminPanel socket={socket} channelId="hang-altalanos" currentUser={{ id: 's1', username: 'Owner', isAdmin: true }} onClose={() => {}} />));
  await settle();
}
const clickTab = async (label: string) => {
  const tab = [...document.querySelectorAll<HTMLButtonElement>('[role=tab]')].find((t) => t.textContent === label);
  act(() => tab!.click());
  await settle();
};
const text = () => document.querySelector('[role=tabpanel]')!.textContent ?? '';
const buttonsIn = (selector: string) => [...document.querySelectorAll(`${selector} button`)].map((b) => b.getAttribute('title') ?? b.textContent);

afterEach(() => {
  act(() => root?.unmount());
  root = null;
  document.body.innerHTML = '';
});

describe('AdminPanel', () => {
  it('renders all 8 tabs, Áttekintés first', async () => {
    await mount(fakeAdminSocket().socket);
    expect([...document.querySelectorAll('[role=tab]')].map((t) => t.textContent))
      .toEqual(['Áttekintés', 'Felhasználók', 'Szerepek', 'Moderáció', 'Napló', 'Közlemény', 'Kaszinó', 'Sakk']);
    expect(text()).toContain('2 fiók');
    expect(text()).toContain('Általános Hang');
    const expected: Record<string, string> = {
      Felhasználók: 'Anna', Szerepek: 'Admin jog megadása', Moderáció: 'szia', Napló: 'Kitiltás',
      Közlemény: 'Csak az éppen online', Kaszinó: 'Még senki nem lépett be', Sakk: 'Szabálytalan lépés'
    };
    for (const [tab, needle] of Object.entries(expected)) {
      await clickTab(tab);
      expect(text(), tab).toContain(needle);
    }
  });

  it('UsersTab: an admin sees no actions on admin/owner rows and no ban on them', async () => {
    const { socket } = fakeAdminSocket({ 'admin:roles': { ok: true, me: { accountId: 'acc-admin', username: 'Mod', isOwner: false }, adminCount: 2, admins: [] } });
    await mount(socket);
    await clickTab('Felhasználók');
    expect(buttonsIn('[data-user=Owner]')).toEqual([]);
    expect(buttonsIn('[data-user=Mod]')).toEqual([]);
    expect(buttonsIn('[data-user=Anna]')).toEqual(['Kiléptetés', 'Némítás', 'Avatar törlése', 'Átnevezés', 'Kitiltás']);
    expect(buttonsIn('[data-user=Bad]')).toContain('Tiltás feloldása');
    expect(buttonsIn('[data-user=Vendeg]')).toEqual(['Kiléptetés']);
  });

  it('UsersTab: an owner can act on an admin but not ban them; timeout sends the preset', async () => {
    const { socket, sent } = fakeAdminSocket();
    await mount(socket);
    await clickTab('Felhasználók');
    expect(buttonsIn('[data-user=Mod]')).toEqual(['Némítás', 'Avatar törlése', 'Átnevezés']);
    act(() => document.querySelector<HTMLButtonElement>('[aria-label="Némítás: Anna"]')!.click());
    const dialog = document.querySelector('[role=dialog][aria-label="Némítás: Anna"]')!;
    act(() => [...dialog.querySelectorAll<HTMLButtonElement>('[role=radio]')].find((b) => b.textContent === '1 óra')!.click());
    await act(async () => { [...dialog.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'Némítás')!.click(); });
    await settle();
    expect(sent.filter(([e]) => e === 'admin:timeout')).toEqual([['admin:timeout', { accountId: 'acc-anna', minutes: 60, reason: undefined }]]);
  });

  it('RolesTab: demote is disabled for owners and for the last admin', async () => {
    await mount(fakeAdminSocket().socket);
    await clickTab('Szerepek');
    const revoke = (name: string) => document.querySelector<HTMLButtonElement>(`[data-admin=${name}] button`)!;
    expect(revoke('Owner').disabled).toBe(true);
    expect(revoke('Owner').title).toBe('A tulajdonos jogai nem vonhatók vissza.');
    expect(revoke('Mod').disabled).toBe(false);
    act(() => root?.unmount());
    document.body.innerHTML = '';

    await mount(fakeAdminSocket({ 'admin:roles': {
      ok: true, me: { accountId: 'acc-admin', username: 'Mod', isOwner: false }, adminCount: 1,
      admins: [{ accountId: 'acc-admin', username: 'Mod', role: 'admin', grantedBy: 'x', grantedAt: 1, online: true }]
    } }).socket);
    await clickTab('Szerepek');
    expect(revoke('Mod').disabled).toBe(true);
    expect(text()).toContain('Az utolsó admin nem távolítható el.');
  });

  it('Moderáció: purge asks with the count and removes the returned ids', async () => {
    const { socket, sent } = fakeAdminSocket();
    await mount(socket);
    await clickTab('Moderáció');
    act(() => [...document.querySelectorAll<HTMLButtonElement>('button')].find((b) => b.textContent === 'Utolsó 10 törlése')!.click());
    expect(document.querySelector('[role=dialog]')!.textContent).toContain('utolsó 10 üzenete');
    await act(async () => { [...document.querySelectorAll<HTMLButtonElement>('[role=dialog] button')].find((b) => b.textContent === 'Törlés')!.click(); });
    await settle();
    expect(sent.filter(([e]) => e === 'admin:chat-purge')).toEqual([['admin:chat-purge', { channelId: 'altalanos', count: 10 }]]);
    expect(text()).toContain('1 üzenet törölve.');
    expect(text()).not.toContain('szia');
  });
});
