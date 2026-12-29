// Settings page sections, each wired to the existing stores. Shared by the desktop page and the mobile detail views.
import React, { createContext, useContext, useEffect, useState, type FormEvent, type KeyboardEvent, type ReactNode } from 'react';
import type { LucideIcon } from 'lucide-react';
import {
  ArrowRight, AtSign, AudioLines, Bell, Check, Coins, Crown, Gauge, Ghost, Headphones, Link, LogOut, Mic,
  ShieldCheck, Sparkles, Swords, Users, Volume2
} from 'lucide-react';
import Avatar from '../../../shared/ui/Avatar';
import { Button, Chip, GlassPanel, Segmented, Select, Slider, Toggle } from '../../../shared/ui/controls';
import { THEMES, setTheme, useTheme, type ThemeId } from '../lib/themeStore';
import { QUALITY_PRESETS, updateCallSettings, useCallSettings, type CallQuality, type CallSettings } from '../../call/lib/callSettings';
import { useAudioDevices } from '../../call/hooks/useAudioDevices';
import { useCallLevels } from '../../call/lib/audioLevel';
import { RINGTONES, previewRingtone } from '../../call/lib/callSounds';
import { VOLUME_KEYS, VOLUME_LABELS, loadAudioSettings } from '../../games/sweepers/lib/audio/settings';
import { loadSweepersQuality, saveSweepersQuality } from '../../games/sweepers/lib/engine/quality';
import { loadMuted, saveMuted } from '../../games/empire/lib/empireAudio';
import type { ProfileUpdate } from '../../auth/types';
import type { SettingsPageProps } from '../types';
import {
  ARENA_KEY_LABELS, ARENA_QUALITIES, ARENA_VOICE_MODES, PROFILE_COLORS, ago, keyCapLabel, readArenaSettings,
  saveArenaBinding, saveArenaQuality, saveArenaSound, saveArenaVoice, updateSweepersAudio, SWEEPERS_QUALITY_OPTIONS, type ArenaAction
} from './adapters';

const cx = (...c: Array<string | false | null | undefined>) => c.filter(Boolean).join(' ');
const FOCUS = 'focus-visible:outline focus-visible:outline-2 focus-visible:outline-glow';
export const hit = (text: string, q: string): boolean => text.toLowerCase().includes(q);

// ---- Context: search query (per section), the "Mentve" flash and the layout ----

interface SettingsCtxValue { q: string; flash: () => void; mobile: boolean }
export const SettingsCtx = createContext<SettingsCtxValue>({ q: '', flash: () => undefined, mobile: false });

/** Predicate for a row/field label under the current search (empty query or a matching section title shows all). */
function useShown(): (label: string, terms?: readonly string[]) => boolean {
  const { q } = useContext(SettingsCtx);
  return (label, terms = []) => !q || hit(label, q) || terms.some((t) => hit(t, q));
}

// ---- Section registry ----

export type SectionId = 'profile' | 'appearance' | 'audio' | 'notifications' | 'network' | 'arena' | 'sweepers' | 'empire' | 'admin';
export type SectionGroup = 'Fiók' | 'Alkalmazás' | 'Játékok' | 'Adminisztráció';

export interface SectionDef {
  id: SectionId;
  label: string;
  mobileLabel?: string;
  subtitle: string;
  mobileSubtitle?: string;
  group: SectionGroup;
  icon: LucideIcon;
  /** Row and field labels inside the section, for the search box. */
  terms: readonly string[];
}

const PROCESSING = ['Zajszűrés', 'Visszhangszűrés', 'Automatikus mikrofonszint'];
export const SECTIONS: readonly SectionDef[] = [
  { id: 'profile', label: 'Profil', group: 'Fiók', icon: AtSign, subtitle: 'Így látnak a többiek a szervereken és a hívásokban.',
    terms: ['Felhasználónév', 'Profil szín', 'Kép feltöltése', 'Profilkép', 'Kép URL'] },
  { id: 'appearance', label: 'Megjelenés', group: 'Alkalmazás', icon: Sparkles, subtitle: 'Válassz témát — az egész alkalmazás átszíneződik, beleértve a játékokat is.',
    mobileSubtitle: 'Az egész alkalmazás átszíneződik.',
    terms: ['Téma', ...THEMES.map((t) => t.label)] },
  { id: 'audio', label: 'Hang és hívás', group: 'Alkalmazás', icon: Mic, subtitle: 'Eszközök, hangfeldolgozás és hangminőség a DM-hívásokhoz (a hangszobák saját beállítást használnak).',
    terms: ['Mikrofon', 'Kimenet', 'Bemeneti szint', 'Hangfeldolgozás', ...PROCESSING, 'Hangminőség', ...Object.values(QUALITY_PRESETS).map((p) => p.label)] },
  { id: 'notifications', label: 'Értesítések és csengőhang', mobileLabel: 'Csengőhang', group: 'Alkalmazás', icon: Bell,
    subtitle: 'Hívás-hangok, hangerő és a bejövő hívások csengőhangja.',
    terms: ['Hívás-hangok engedélyezése', 'Értesítési hangerő', 'Csengőhang', 'Asztali értesítések', ...RINGTONES.map((r) => r.label)] },
  { id: 'network', label: 'Hálózat', group: 'Alkalmazás', icon: Gauge, subtitle: 'Mérd meg a kapcsolatod — a ping a taglistában is megjelenik a neved mellett.',
    terms: ['Sebességteszt indítása', 'Ping', 'Letöltés', 'Feltöltés'] },
  { id: 'arena', label: 'Arena', group: 'Játékok', icon: Swords, subtitle: 'Grafika, hangcsevegés és billentyűk.',
    terms: ['Grafikai minőség', 'Hangcsevegés játék közben', 'Játékhang', 'Billentyűk', ...Object.values(ARENA_KEY_LABELS)] },
  { id: 'sweepers', label: 'Miskolc Sweepers', group: 'Játékok', icon: Ghost, subtitle: 'Grafika, hangerők és némítás.',
    terms: ['Grafikai minőség', ...SWEEPERS_QUALITY_OPTIONS.map((o) => o.label), ...Object.values(VOLUME_LABELS), 'Összes hang némítása'] },
  { id: 'empire', label: 'Empire', group: 'Játékok', icon: Crown, subtitle: 'Játékhang.', terms: ['Játékhang némítása'] },
  { id: 'admin', label: 'Admin panel', group: 'Adminisztráció', icon: ShieldCheck, subtitle: 'Szerver-szintű eszközök. Csak adminisztrátoroknak látszik.',
    terms: ['Moderáció', 'Casino', 'Sakk'] }
];

export const GAMES_SUBTITLE = 'Játékonkénti grafika, hang és billentyűk. Ezek csak ezen az eszközön tárolódnak.';

// ---- Building blocks ----

export function IconTile({ icon: Icon, tone = 'text-accent-ice' }: { icon: LucideIcon; tone?: string }) {
  return (
    <span className={cx('flex items-center justify-center w-10 h-10 shrink-0 rounded-xl bg-surface-2/80 border border-line', tone)}>
      <Icon className="w-[18px] h-[18px]" aria-hidden="true" />
    </span>
  );
}

export function SectionCard({ id, icon, title, subtitle, aside, children }:
  { id?: string; icon: LucideIcon; title: string; subtitle: string; aside?: ReactNode; children: ReactNode }) {
  return (
    <GlassPanel as="section" id={id} aria-labelledby={id && `${id}-title`} className="p-6 lg:p-7 scroll-mt-24">
      <header className="flex items-start gap-3.5 mb-6">
        <IconTile icon={icon} />
        <div className="min-w-0 flex-1">
          <h2 id={id && `${id}-title`} className="text-xl font-bold text-fg leading-tight">{title}</h2>
          <p className="text-[13px] text-fg-muted mt-0.5">{subtitle}</p>
        </div>
        {aside}
      </header>
      {children}
    </GlassPanel>
  );
}

export function SubCard({ id, icon: Icon, title, children }: { id: string; icon: LucideIcon; title: string; children: ReactNode }) {
  return (
    <section id={id} aria-labelledby={`${id}-title`} className="rounded-2xl bg-surface-1/70 border border-line p-5 scroll-mt-24">
      <h3 id={`${id}-title`} className="flex items-center gap-2 text-[15px] font-bold text-fg mb-4">
        <Icon className="w-4 h-4 text-accent-cyan" aria-hidden="true" />{title}
      </h3>
      {children}
    </section>
  );
}

const FieldLabel = ({ children, id }: { children: ReactNode; id?: string }) => (
  <div id={id} className="text-[11px] font-bold uppercase tracking-[0.08em] text-fg-faint mb-2">{children}</div>
);

function Field({ label, terms, className, children }: { label: string; terms?: readonly string[]; className?: string; children: ReactNode }) {
  const shown = useShown();
  if (!shown(label, terms)) return null;
  return <div className={className}><FieldLabel>{label}</FieldLabel>{children}</div>;
}

function Row({ label, hint, children }: { label: string; hint?: string; children: ReactNode }) {
  const shown = useShown();
  if (!shown(label)) return null;
  return (
    <div className="flex items-center justify-between gap-4 py-3 border-t border-line/60 first:border-t-0">
      <div className="min-w-0">
        <div className="text-sm font-semibold text-fg">{label}</div>
        {hint && <div className="text-xs text-fg-muted mt-0.5">{hint}</div>}
      </div>
      {children}
    </div>
  );
}

/** Arrow-key handling for a radiogroup container: selects the neighbour and moves focus to it. */
function radioKeys<T extends string>(e: KeyboardEvent<HTMLElement>, ids: readonly T[], current: T, select: (id: T) => void) {
  const d = e.key === 'ArrowRight' || e.key === 'ArrowDown' ? 1 : e.key === 'ArrowLeft' || e.key === 'ArrowUp' ? -1 : 0;
  if (!d) return;
  e.preventDefault();
  const i = (Math.max(0, ids.indexOf(current)) + d + ids.length) % ids.length;
  select(ids[i]!);
  e.currentTarget.querySelectorAll<HTMLElement>('[role="radio"]')[i]?.focus();
}

const RadioDot = ({ on }: { on: boolean }) => (
  <span className={cx('flex items-center justify-center w-5 h-5 shrink-0 rounded-full border-2', on ? 'border-on-accent bg-on-accent/10' : 'border-fg-faint')}>
    {on && <span className="w-2 h-2 rounded-full bg-on-accent" />}
  </span>
);

// ---- Profile ----

const COLOR_NAMES = ['Lila', 'Indigókék', 'Menta', 'Karmazsin', 'Borostyán', 'Cián', 'Korall', 'Ibolya'];

function ProfileBody({ currentUser, onSaveProfile, profileError, onEditProfile }: SettingsPageProps) {
  const { flash, mobile } = useContext(SettingsCtx);
  const shown = useShown();
  const [name, setName] = useState(currentUser?.username ?? '');
  const [url, setUrl] = useState(currentUser?.avatarUrl ?? '');
  const [localError, setLocalError] = useState('');
  useEffect(() => setName(currentUser?.username ?? ''), [currentUser?.username]);
  useEffect(() => setUrl(currentUser?.avatarUrl ?? ''), [currentUser?.avatarUrl]);
  if (!currentUser) return null;
  const color = currentUser.avatarColor || PROFILE_COLORS[0];
  const known = PROFILE_COLORS.some((c) => c.toLowerCase() === color.toLowerCase());

  // Same validation and payload as EditProfileModal.handleSave.
  const save = (patch: Partial<ProfileUpdate>) => {
    const update: ProfileUpdate = { username: currentUser.username, avatarColor: color, avatarUrl: currentUser.avatarUrl?.trim() || null, ...patch };
    const clean = update.username.trim();
    if (clean.length < 2 || clean.length > 24) { setLocalError('A felhasználónév 2 és 24 karakter közötti legyen!'); return; }
    setLocalError('');
    onSaveProfile({ ...update, username: clean });
    flash();
  };
  const submitName = (e: FormEvent) => { e.preventDefault(); save({ username: name }); };
  // Same field as EditProfileModal's image URL; an empty value removes the picture.
  const submitUrl = (e: FormEvent) => { e.preventDefault(); save({ avatarUrl: url.trim() || null }); };
  const dirty = name.trim() !== currentUser.username;
  const urlDirty = url.trim() !== (currentUser.avatarUrl?.trim() ?? '');
  const error = localError || profileError;

  return (
    <div className={cx('grid gap-7', !mobile && 'md:grid-cols-[200px_1fr]')}>
      <div className="flex flex-col items-center gap-3">
        <Avatar user={currentUser} size="2xl" status="online" />
        <Button kind="glass" onClick={onEditProfile} className="w-full max-w-[160px] whitespace-nowrap"><ArrowRight className="w-4 h-4" aria-hidden="true" />Kép feltöltése</Button>
        <span className="text-[11px] text-fg-faint">PNG · JPG · GIF</span>
      </div>
      <div className="space-y-5 min-w-0">
        {error && <div role="alert" className="px-3 py-2 rounded-xl bg-danger/15 border border-danger/40 text-danger text-xs font-semibold">{error}</div>}
        {shown('Felhasználónév') && (
          <form onSubmit={submitName}>
            <label htmlFor="settings-username"><FieldLabel>Felhasználónév</FieldLabel></label>
            <div className="flex gap-2">
              <div className="flex-1 flex items-center h-11 rounded-xl bg-surface-2 border border-line focus-within:border-glow">
                <AtSign className="w-4 h-4 ml-3.5 text-fg-muted" aria-hidden="true" />
                <input id="settings-username" value={name} maxLength={24} onChange={(e) => setName(e.target.value)} autoComplete="off"
                  className="flex-1 min-w-0 h-full bg-transparent px-3 text-sm font-medium text-fg outline-none" />
              </div>
              {dirty && <Button type="submit"><Check className="w-4 h-4" aria-hidden="true" />Mentés</Button>}
            </div>
          </form>
        )}
        <Field label="Profil szín">
          <div role="radiogroup" aria-label="Profil szín" className="flex flex-wrap gap-2.5"
            onKeyDown={(e) => radioKeys(e, PROFILE_COLORS, color as (typeof PROFILE_COLORS)[number], (c) => save({ avatarColor: c }))}>
            {PROFILE_COLORS.map((c, i) => {
              const on = c.toLowerCase() === color.toLowerCase();
              return (
                <button key={c} type="button" role="radio" aria-checked={on} aria-label={COLOR_NAMES[i]} tabIndex={on || (!known && i === 0) ? 0 : -1}
                  onClick={() => save({ avatarColor: c })}
                  className={cx('w-8 h-8 rounded-full transition', FOCUS, on ? 'ring-2 ring-offset-2 ring-offset-surface-1 ring-accent-ice scale-110' : 'hover:scale-110')}
                  style={{ background: c }} />
              );
            })}
          </div>
        </Field>
        {shown('Saját profilkép · kép URL', ['Profilkép', 'Kép URL']) && (
          <form onSubmit={submitUrl}>
            <label htmlFor="settings-avatar-url"><FieldLabel>Saját profilkép · kép URL</FieldLabel></label>
            <div className="flex gap-2">
              <div className="flex-1 flex items-center h-11 rounded-xl bg-surface-2 border border-line focus-within:border-glow">
                <Link className="w-4 h-4 ml-3.5 text-fg-muted" aria-hidden="true" />
                <input id="settings-avatar-url" type="url" value={url} onChange={(e) => setUrl(e.target.value)} autoComplete="off" placeholder="Vagy illessz be egy kép URL-t..."
                  className="flex-1 min-w-0 h-full bg-transparent px-3 text-sm font-medium text-fg placeholder:text-fg-faint outline-none" />
              </div>
              {urlDirty && <Button type="submit"><Check className="w-4 h-4" aria-hidden="true" />Mentés</Button>}
            </div>
          </form>
        )}
      </div>
    </div>
  );
}

// ---- Appearance ----

type Theme = (typeof THEMES)[number];
const THEME_IDS = THEMES.map((t) => t.id);
const Dots = ({ colors }: { colors: readonly string[] }) => (
  <span className="flex gap-1" aria-hidden="true">{colors.map((c) => <span key={c} className="w-1.5 h-1.5 rounded-full" style={{ background: c }} />)}</span>
);

function ThemeTile({ theme, active, onSelect }: { theme: Theme; active: boolean; onSelect: () => void }) {
  const [bg, surface, a1, a2, a3] = theme.preview;
  return (
    <button type="button" role="radio" aria-checked={active} aria-label={theme.label} tabIndex={active ? 0 : -1} onClick={onSelect}
      className={cx('text-left rounded-2xl p-2 border transition', FOCUS, active
        ? 'border-glow bg-surface-2/80 shadow-[0_0_0_1px_rgb(var(--border-glow)/0.5),0_10px_30px_-8px_rgb(var(--accent-blue)/0.7)]'
        : 'border-line bg-surface-1/60 hover:border-glow/60')}>
      {/* Theme data, not UI color: the tile is painted from the theme's own preview palette. */}
      <span className="flex gap-3 h-[100px] rounded-xl p-3.5 overflow-hidden" style={{ background: `linear-gradient(135deg, ${surface}, ${bg})` }} aria-hidden="true">
        <span className="flex flex-col justify-center gap-2">{[a1, a2, a3].map((c) => <span key={c} className="w-3 h-3 rounded-full" style={{ background: c }} />)}</span>
        <span className="flex-1 flex flex-col justify-center gap-2">
          <span className="h-1.5 w-4/5 rounded-full" style={{ background: `${a1}88` }} />
          <span className="h-1.5 w-3/5 rounded-full" style={{ background: `${a2}55` }} />
          <span className="h-1.5 w-11/12 rounded-full" style={{ background: `${a3}55` }} />
          <span className="h-3.5 w-1/2 rounded-full mt-1.5" style={{ background: `linear-gradient(90deg, ${a1}, ${a2})` }} />
        </span>
      </span>
      <span className="flex items-center justify-between gap-2 px-1 pt-2 pb-0.5">
        <span className={cx('text-[13px] truncate', active ? 'font-bold text-fg' : 'font-medium text-fg-muted')}>{theme.label}</span>
        {active ? <Chip>Aktív</Chip> : <Dots colors={[a1, a2, a3]} />}
      </span>
    </button>
  );
}

function ThemeRow({ theme, active, onSelect }: { theme: Theme; active: boolean; onSelect: () => void }) {
  const [bg, surface, a1, a2, a3] = theme.preview;
  return (
    <button type="button" role="radio" aria-checked={active} tabIndex={active ? 0 : -1} onClick={onSelect}
      className={cx('w-full flex items-center gap-3 px-2.5 py-2 rounded-[14px] border text-left transition', FOCUS, active
        ? 'border-glow bg-surface-2/80 shadow-[0_8px_26px_-8px_rgb(var(--accent-blue)/0.7)]' : 'border-line bg-surface-1/60')}>
      <span className="flex items-center justify-center w-[52px] h-9 rounded-xl" style={{ background: `linear-gradient(135deg, ${surface}, ${bg})` }} aria-hidden="true">
        <span className="w-5 h-5 rounded-full" style={{ background: `linear-gradient(135deg, ${a1}, ${a2})`, boxShadow: `0 0 12px ${a1}99` }} />
      </span>
      <span className={cx('flex-1 text-[15px]', active ? 'font-bold text-fg' : 'font-medium text-fg-muted')}>{theme.label}</span>
      <Dots colors={[a1, a2, a3]} />
      <span className={cx('flex items-center justify-center w-5 h-5 ml-1 rounded-full border-2', active ? 'border-fg bg-fg' : 'border-fg-faint')}>
        {active && <span className="w-2 h-2 rounded-full bg-accent-blue" />}
      </span>
    </button>
  );
}

function AppearanceBody() {
  const { flash, mobile } = useContext(SettingsCtx);
  const shown = useShown();
  const current = useTheme();
  const pick = (id: ThemeId) => { setTheme(id); flash(); };
  const Item = mobile ? ThemeRow : ThemeTile;
  if (!shown('Téma', THEMES.map((t) => t.label))) return null;
  return (
    <div role="radiogroup" aria-label="Téma" onKeyDown={(e) => radioKeys(e, THEME_IDS, current, pick)}
      className={mobile ? 'space-y-2.5' : 'grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-3'}>
      {THEMES.map((t) => <Item key={t.id} theme={t} active={t.id === current} onSelect={() => pick(t.id)} />)}
    </div>
  );
}

// ---- Audio and calls ----

const HINTS = {
  noiseSuppression: 'Csökkenti a háttérzajt (ventilátor, billentyűzet).',
  echoCancellation: 'Megakadályozza, hogy a hangszóró hangja visszajusson a mikrofonba. Fejhallgató nélkül érdemes bekapcsolva hagyni.',
  autoGainControl: 'Egyenletes hangerő, torzítás nélkül.'
};
const QUALITY_IDS = Object.keys(QUALITY_PRESETS) as CallQuality[];

function AudioBody({ callApi }: SettingsPageProps) {
  const { flash, mobile } = useContext(SettingsCtx);
  const settings = useCallSettings();
  const devices = useAudioDevices();
  const inCall = !!callApi?.isInCall;
  const update = (patch: Partial<CallSettings>) => { updateCallSettings(patch); flash(); };
  // As AudioSettings: processing changes are re-applied to a running call.
  const processing = (patch: Partial<CallSettings>) => { update(patch); if (inCall) setTimeout(() => callApi?.reapplyProcessing(), 0); };
  const pickQuality = (id: CallQuality) => update({ quality: id });

  return (
    <div className="space-y-6">
      <div className={cx('flex flex-col gap-x-8 gap-y-5 [&>*]:flex-1 [&>*]:min-w-0', !mobile && 'md:flex-row')}>
        <div className="space-y-5 empty:hidden">
          <Field label="Mikrofon">
            <Select aria-label="Mikrofon" icon={<Mic className="w-4 h-4" />} value={settings.inputDeviceId}
              onChange={(e) => { update({ inputDeviceId: e.target.value }); if (inCall) callApi?.setInputDevice(e.target.value); }}>
              <option value="default">Rendszer alapértelmezett</option>
              {devices.inputs.filter((d) => d.deviceId && d.deviceId !== 'default').map((d, i) => (
                <option key={d.deviceId} value={d.deviceId}>{d.label || `Mikrofon ${i + 1}`}</option>
              ))}
            </Select>
          </Field>
          <Field label="Kimenet (hangszóró / fejhallgató)" terms={['Kimenet']}>
            {devices.supportsOutputSelection ? (
              <Select aria-label="Kimenet" icon={<Headphones className="w-4 h-4" />} value={settings.outputDeviceId}
                onChange={(e) => { update({ outputDeviceId: e.target.value }); if (inCall) callApi?.setOutputDevice(e.target.value); }}>
                <option value="default">Rendszer alapértelmezett</option>
                {devices.outputs.filter((d) => d.deviceId && d.deviceId !== 'default').map((d, i) => (
                  <option key={d.deviceId} value={d.deviceId}>{d.label || `Kimenet ${i + 1}`}</option>
                ))}
              </Select>
            ) : (
              <p className="text-xs text-fg-muted">Ez a böngésző nem támogatja a hangkimenet választását – a rendszer alapértelmezett kimenete szól.</p>
            )}
          </Field>
          <Field label="Bemeneti szint"><InputMeter inCall={inCall} /></Field>
        </div>
        <Field label="Hangfeldolgozás" terms={PROCESSING}>
          <Row label="Zajszűrés" hint={HINTS.noiseSuppression}>
            <Toggle label="Zajszűrés" checked={settings.noiseSuppression} onChange={(v) => processing({ noiseSuppression: v })} />
          </Row>
          <Row label="Visszhangszűrés" hint={HINTS.echoCancellation}>
            <Toggle label="Visszhangszűrés" checked={settings.echoCancellation} onChange={(v) => processing({ echoCancellation: v })} />
          </Row>
          <Row label="Automatikus mikrofonszint" hint={HINTS.autoGainControl}>
            <Toggle label="Automatikus mikrofonszint" checked={settings.autoGainControl} onChange={(v) => processing({ autoGainControl: v })} />
          </Row>
        </Field>
      </div>
      <Field label="Hangminőség" terms={Object.values(QUALITY_PRESETS).map((p) => p.label)}>
        <div role="radiogroup" aria-label="Hangminőség" className={cx('grid gap-3', !mobile && 'sm:grid-cols-3')}
          onKeyDown={(e) => radioKeys(e, QUALITY_IDS, settings.quality, pickQuality)}>
          {QUALITY_IDS.map((id) => {
            const q = QUALITY_PRESETS[id];
            const on = settings.quality === id;
            return (
              <button key={id} type="button" role="radio" aria-checked={on} tabIndex={on ? 0 : -1} onClick={() => pickQuality(id)}
                className={cx('flex items-center gap-3 px-4 py-3 rounded-xl border text-left transition', FOCUS, on
                  ? 'border-glow bg-gradient-to-br from-accent-blue/45 to-accent-indigo/30 shadow-[0_6px_22px_-8px_rgb(var(--accent-blue)/0.7)]'
                  : 'border-line bg-surface-1/60 hover:border-glow/60')}>
                <RadioDot on={on} />
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-fg">{q.label}</span>
                  <span className="block text-[11px] text-fg-muted">{q.hint}</span>
                </span>
              </button>
            );
          })}
        </div>
      </Field>
    </div>
  );
}

const METER_BARS = 30;

/** Own-mic level of the running DM call (the call's meter); idle outside a call. */
function InputMeter({ inCall }: { inCall: boolean }) {
  const lit = Math.round(useCallLevels().local * METER_BARS);
  return (
    <div>
      <div className="flex gap-[3px] h-4" role="meter" aria-label="Bemeneti szint" aria-valuemin={0} aria-valuemax={METER_BARS} aria-valuenow={lit}>
        {Array.from({ length: METER_BARS }, (_, i) => (
          <span key={i} className={cx('flex-1 max-w-[7px] rounded-[2px] transition-colors', i < lit ? (i < METER_BARS * 0.5 ? 'bg-accent-blue' : 'bg-accent-cyan') : 'bg-surface-3')} />
        ))}
      </div>
      {!inCall && <p className="text-[11px] text-fg-faint mt-1.5">Hívás közben mutatja a mikrofonod szintjét.</p>}
    </div>
  );
}

// ---- Notifications and ringtone ----

function NotificationsBody() {
  const { flash, mobile } = useContext(SettingsCtx);
  const shown = useShown();
  const settings = useCallSettings();
  const update = (patch: Partial<CallSettings>) => { updateCallSettings(patch); flash(); };
  const notifSupported = typeof Notification !== 'undefined';
  const ringIds = RINGTONES.map((r) => r.id);
  return (
    <div className="space-y-5">
      <Row label="Hívás-hangok engedélyezése" hint="Csengőhang, kicsengés, kapcsolódás, befejezés. Beszélgetés közben nem szól semmi zavaró.">
        <Toggle label="Hívás-hangok engedélyezése" checked={settings.soundsEnabled} onChange={(v) => update({ soundsEnabled: v })} />
      </Row>
      {shown('Értesítési hangerő') && (
        // As AudioSettings: releasing the slider plays the selected ringtone at the new volume.
        <div onPointerUp={() => previewRingtone(settings.ringtone)} onKeyUp={() => previewRingtone(settings.ringtone)}>
          <Slider label="Értesítési hangerő" value={Math.round(settings.volume * 100)} onChange={(v) => update({ volume: v / 100 })} />
        </div>
      )}
      <Field label="Csengőhang" terms={RINGTONES.map((r) => r.label)}>
        <div role="radiogroup" aria-label="Csengőhang" className={cx('grid gap-3', mobile ? 'grid-cols-1' : 'grid-cols-2 lg:grid-cols-4')}
          onKeyDown={(e) => radioKeys(e, ringIds, settings.ringtone, (id) => update({ ringtone: id }))}>
          {RINGTONES.map((r) => {
            const on = settings.ringtone === r.id;
            return (
              <div key={r.id} className="relative">
                <div role="radio" aria-checked={on} aria-label={r.label} tabIndex={on ? 0 : -1}
                  onClick={() => update({ ringtone: r.id })}
                  onKeyDown={(e) => { if (e.key === 'Enter' || e.key === ' ') { e.preventDefault(); update({ ringtone: r.id }); } }}
                  className={cx('flex items-center gap-3 pl-[3.75rem] pr-3 py-2.5 rounded-xl border cursor-pointer transition', FOCUS, on
                    ? 'border-glow bg-accent-blue/15 shadow-[0_6px_22px_-10px_rgb(var(--accent-blue)/0.8)]' : 'border-line bg-surface-1/60 hover:border-glow/60')}>
                  <span className="min-w-0 flex-1">
                    <span className="block text-sm font-semibold text-fg truncate">{r.label}</span>
                    <span className="block text-[11px] text-fg-muted truncate">{on ? 'Kiválasztva' : 'Meghallgatás'}</span>
                  </span>
                  <AudioLines className={cx('w-5 h-5 shrink-0', on ? 'text-accent-cyan' : 'text-fg-faint')} aria-hidden="true" />
                </div>
                <button type="button" aria-label={`${r.label} meghallgatása`} onClick={() => previewRingtone(r.id)}
                  className={cx('absolute left-3 top-1/2 -translate-y-1/2 flex items-center justify-center w-9 h-9 shrink-0 rounded-full transition active:scale-90', FOCUS,
                    on ? 'bg-accent-grad text-on-accent' : 'bg-surface-3 text-fg-muted hover:text-fg')}>
                  <Volume2 className="w-4 h-4" aria-hidden="true" />
                </button>
              </div>
            );
          })}
        </div>
      </Field>
      {notifSupported && Notification.permission !== 'granted' && shown('Asztali értesítések') && (
        <Button kind="glass" className="w-full" disabled={Notification.permission === 'denied'}
          onClick={() => Notification.requestPermission().then(() => updateCallSettings({}))}>
          <Bell className="w-4 h-4" aria-hidden="true" />
          {Notification.permission === 'denied' ? 'Az értesítések le vannak tiltva a böngészőben' : 'Asztali értesítések engedélyezése bejövő híváshoz'}
        </Button>
      )}
    </div>
  );
}

// ---- Network ----

function Stat({ label, value, unit, tone }: { label: string; value: number; unit: string; tone: string }) {
  return (
    <div className="flex-1 min-w-[120px] rounded-2xl bg-surface-1/70 border border-line px-4 py-3.5">
      <div className="text-[10px] font-bold uppercase tracking-[0.1em] text-fg-faint">{label}</div>
      <div className="mt-1 flex items-baseline gap-1.5"><span className={cx('text-[28px] font-extrabold leading-none tabular-nums', tone)}>{value}</span><span className="text-xs text-fg-muted">{unit}</span></div>
    </div>
  );
}

function NetworkBody({ onOpenSpeedTest, lastSpeedTest: r }: SettingsPageProps) {
  const { mobile } = useContext(SettingsCtx);
  return (
    <div className={cx('flex flex-col gap-4', !mobile && 'sm:flex-row sm:items-center')}>
      {r ? (
        <div className="flex-1 flex flex-wrap gap-3">
          <Stat label="Ping" value={Math.round(r.ping)} unit="ms" tone="text-online" />
          <Stat label="Letöltés" value={Math.round(r.download)} unit="Mbit/s" tone="text-accent-cyan" />
          <Stat label="Feltöltés" value={Math.round(r.upload)} unit="Mbit/s" tone="text-fg" />
        </div>
      ) : (
        <p className="flex-1 text-sm text-fg-muted">Még nincs mérés. Az eredmény (ping, letöltés, feltöltés) itt és a taglistában is megjelenik.</p>
      )}
      <div className="shrink-0 flex flex-col items-stretch sm:items-end gap-1.5">
        <Button onClick={onOpenSpeedTest}><ArrowRight className="w-4 h-4" aria-hidden="true" />Sebességteszt indítása</Button>
        {r && <span className="text-[11px] text-fg-faint text-right">Utolsó mérés: {ago(r.testedAt)}</span>}
      </div>
    </div>
  );
}

// ---- Games ----

const ACTIONS = Object.keys(ARENA_KEY_LABELS) as ArenaAction[];

function ArenaBody() {
  const { flash } = useContext(SettingsCtx);
  const shown = useShown();
  const [s, setS] = useState(readArenaSettings);
  const [waiting, setWaiting] = useState<ArenaAction | null>(null);

  useEffect(() => {
    if (!waiting) return undefined;
    // Capture phase, so the key never reaches the page's Esc-to-close or the chat behind it.
    const onKey = (e: globalThis.KeyboardEvent) => {
      setWaiting(null);
      // Tab and typing in a field are not bindings: let them through and cancel.
      if (e.code === 'Tab' || (e.target as HTMLElement | null)?.closest?.('input, textarea, select, [contenteditable="true"]')) return;
      e.preventDefault();
      e.stopImmediatePropagation();
      if (e.code === 'Escape') return;
      setS((cur) => ({ ...cur, bindings: saveArenaBinding(cur.bindings, waiting, e.code) }));
      flash();
    };
    window.addEventListener('keydown', onKey, { capture: true, once: true });
    return () => window.removeEventListener('keydown', onKey, { capture: true });
  }, [waiting, flash]);

  return (
    <div className="space-y-4">
      <Field label="Grafikai minőség">
        <Segmented label="Grafikai minőség" options={ARENA_QUALITIES} value={s.quality}
          onChange={(quality) => { saveArenaQuality(quality); setS({ ...s, quality }); flash(); }} />
      </Field>
      <Field label="Hangcsevegés játék közben">
        <Select aria-label="Hangcsevegés játék közben" icon={<Users className="w-4 h-4" />} value={s.voice}
          onChange={(e) => { saveArenaVoice(e.target.value); setS({ ...s, voice: e.target.value }); flash(); }}>
          {ARENA_VOICE_MODES.map((m) => <option key={m.value} value={m.value}>{m.label}</option>)}
        </Select>
      </Field>
      <Row label="Játékhang">
        <Toggle label="Játékhang" checked={s.sound} onChange={(sound) => { saveArenaSound(sound); setS({ ...s, sound }); flash(); }} />
      </Row>
      <Field label="Billentyűk · kattints és nyomj gombot" terms={['Billentyűk', ...Object.values(ARENA_KEY_LABELS)]}>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-2">
          {ACTIONS.filter((a) => shown('Billentyűk', [ARENA_KEY_LABELS[a]])).map((a) => {
            const on = waiting === a;
            return (
              <button key={a} type="button" onClick={() => setWaiting(on ? null : a)} onBlur={() => { if (on) setWaiting(null); }} aria-pressed={on}
                aria-label={`${ARENA_KEY_LABELS[a]}: ${on ? 'nyomj gombot' : keyCapLabel(s.bindings[a])}`}
                className={cx('flex items-center justify-between gap-2 min-w-0 h-10 pl-3 pr-1.5 rounded-xl border text-xs transition', FOCUS,
                  on ? 'border-glow bg-accent-blue/15' : 'border-line bg-surface-2/60 hover:border-glow/60')}>
                <span className="truncate text-fg-muted">{ARENA_KEY_LABELS[a]}</span>
                <kbd className={cx('shrink-0 px-2 py-1 rounded-md font-sans font-bold text-[11px]', on ? 'bg-accent-grad text-on-accent animate-pulse' : 'bg-surface-3 text-fg border border-line')}>
                  {on ? 'Nyomj gombot...' : keyCapLabel(s.bindings[a])}
                </kbd>
              </button>
            );
          })}
        </div>
        <p className="text-[11px] text-fg-faint mt-2">A változás a következő meccstől érvényes.</p>
      </Field>
    </div>
  );
}

function SweepersBody() {
  const { flash } = useContext(SettingsCtx);
  const shown = useShown();
  const [s, setS] = useState(loadAudioSettings);
  const [quality, setQuality] = useState(loadSweepersQuality);
  const patch = (p: Parameters<typeof updateSweepersAudio>[1]) => { setS((cur) => updateSweepersAudio(cur, p)); flash(); };
  return (
    <div className="space-y-4">
      <Field label="Grafikai minőség" terms={SWEEPERS_QUALITY_OPTIONS.map((o) => o.label)}>
        <Segmented label="Grafikai minőség" options={SWEEPERS_QUALITY_OPTIONS} value={quality}
          onChange={(q) => { saveSweepersQuality(q); setQuality(q); flash(); }} />
        <p className="text-[11px] text-fg-faint mt-2">A Magas és az Ultra filmes utófeldolgozást (árnyékolás, fénynyalábok, ragyogás), felhős eget és élő várost kapcsol be, erős gépet kíván. A változás a következő játékindítástól érvényes.</p>
      </Field>
      {VOLUME_KEYS.filter((k) => shown(VOLUME_LABELS[k])).map((k) => (
        <Slider key={k} label={VOLUME_LABELS[k]} value={s[k]} onChange={(v) => patch({ [k]: v })} />
      ))}
      <Row label="Összes hang némítása">
        <Toggle label="Összes hang némítása" checked={s.muted} onChange={(muted) => patch({ muted })} />
      </Row>
    </div>
  );
}

function EmpireBody() {
  const { flash } = useContext(SettingsCtx);
  const [muted, setMuted] = useState(loadMuted);
  return (
    <Row label="Játékhang némítása">
      <Toggle label="Játékhang némítása" checked={muted} onChange={(v) => { saveMuted(v); setMuted(v); flash(); }} />
    </Row>
  );
}

// ---- Admin ----

const ADMIN_TILES = [
  { label: 'Moderáció', hint: 'Felhasználók és üzenetek kezelése', icon: ShieldCheck },
  { label: 'Casino', hint: 'Egyenlegek és játékbeállítások', icon: Coins },
  { label: 'Sakk', hint: 'Meccsek és értékszámok kezelése', icon: Crown }
];

function AdminBody({ onOpenAdmin }: SettingsPageProps) {
  const { mobile } = useContext(SettingsCtx);
  const shown = useShown();
  if (!onOpenAdmin) return null;
  return (
    <div className={cx('grid gap-3', !mobile && 'sm:grid-cols-3')}>
      {ADMIN_TILES.filter((t) => shown(t.label)).map(({ label, hint, icon }) => (
        <button key={label} type="button" onClick={onOpenAdmin}
          className={cx('group text-left rounded-2xl bg-surface-1/70 border border-line p-4 hover:border-warn/50 transition', FOCUS)}>
          <IconTile icon={icon} tone="text-warn" />
          <span className="block mt-3 text-[15px] font-bold text-fg">{label}</span>
          <span className="block text-xs text-fg-muted mt-0.5">{hint}</span>
          <span className="inline-flex items-center gap-1 mt-3 text-xs font-semibold text-fg group-hover:text-accent-ice">Megnyitás <ArrowRight className="w-3 h-3" aria-hidden="true" /></span>
        </button>
      ))}
    </div>
  );
}

// ---- Logout ----

export function LogoutCard({ onLogout }: { onLogout: () => void }) {
  return (
    <section aria-label="Kijelentkezés"
      className="flex flex-col sm:flex-row sm:items-center gap-4 justify-between rounded-3xl p-6 border border-danger/30 bg-gradient-to-r from-danger/10 to-surface-1/50">
      <div>
        <h2 className="text-[15px] font-bold text-fg">Kijelentkezés</h2>
        <p className="text-xs text-fg-muted mt-0.5">Kilépés erről az eszközről. A helyi beállítások (hang, téma, billentyűk) megmaradnak.</p>
      </div>
      <Button kind="danger" onClick={onLogout} className="shrink-0"><LogOut className="w-4 h-4" aria-hidden="true" />Kijelentkezés</Button>
    </section>
  );
}

export function SectionBody({ id, props }: { id: SectionId; props: SettingsPageProps }) {
  switch (id) {
    case 'profile': return <ProfileBody {...props} />;
    case 'appearance': return <AppearanceBody />;
    case 'audio': return <AudioBody {...props} />;
    case 'notifications': return <NotificationsBody />;
    case 'network': return <NetworkBody {...props} />;
    case 'arena': return <ArenaBody />;
    case 'sweepers': return <SweepersBody />;
    case 'empire': return <EmpireBody />;
    case 'admin': return <AdminBody {...props} />;
  }
}

