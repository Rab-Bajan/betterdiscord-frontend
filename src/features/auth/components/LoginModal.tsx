import React, { useState, type FormEvent } from 'react';
import Avatar from '../../../shared/ui/Avatar';
import { User, Lock, LogIn, UserPlus, Shield, Eye, EyeOff, Volume2, MessageSquare, Gamepad2, ArrowRight, AlertTriangle } from 'lucide-react';
import { Button, Segmented } from '../../../shared/ui/controls';
import type { LoginRequest } from '../types';

const DEFAULT_AVATAR_COLOR = '#7655F5';

const AVATAR_COLORS = [
  DEFAULT_AVATAR_COLOR, // SharkVoic Purple
  '#536CFF', // Indigo Blue
  '#28C997', // Emerald Green
  '#E94B64', // Crimson Red
  '#F5A623', // Amber Gold
  '#00D2D3', // Cyan
  '#FF7675', // Coral
  '#9B59B6'  // Purple
];

type LoginMode = LoginRequest['type'];

interface LoginModalProps {
  onLogin: (request: LoginRequest) => void;
  authError: string | null;
}

export default function LoginModal({ onLogin, authError }: LoginModalProps) {
  const [mode, setMode] = useState<LoginMode>('login');
  const [username, setUsername] = useState('');
  const [password, setPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [selectedColor, setSelectedColor] = useState(DEFAULT_AVATAR_COLOR);
  const [localError, setLocalError] = useState('');

  const displayError = authError || localError;

  const handleSubmit = (e: FormEvent) => {
    e.preventDefault();
    const trimmed = username.trim();
    if (!trimmed) {
      setLocalError('Kérlek adj meg egy felhasználónevet!');
      return;
    }
    if (trimmed.length < 2 || trimmed.length > 24) {
      setLocalError('A név 2 és 24 karakter közötti legyen!');
      return;
    }

    if (mode === 'login') {
      if (!password) {
        setLocalError('Kérlek add meg a jelszót!');
        return;
      }
      onLogin({
        type: 'login',
        username: trimmed,
        password
      });
    } else if (mode === 'register') {
      if (!password || password.length < 4) {
        setLocalError('A jelszó legalább 4 karakter hosszú legyen!');
        return;
      }
      onLogin({
        type: 'register',
        username: trimmed,
        password,
        avatarColor: selectedColor
      });
    } else {
      // Guest
      onLogin({
        type: 'guest',
        username: trimmed,
        avatarColor: selectedColor
      });
    }
  };

  const switchMode = (m: LoginMode) => { setMode(m); setLocalError(''); };
  const inputCls = 'w-full h-12 pl-11 pr-11 rounded-xl bg-surface-2/70 border border-white/10 focus:border-accent-blue focus:shadow-[0_0_0_3px_rgb(var(--accent-blue)/0.15)] outline-none text-sm text-fg font-medium placeholder:text-fg-faint transition';
  const labelCls = 'block text-[11px] font-semibold uppercase tracking-[0.14em] mb-2 text-fg-muted';

  return (
    <div className="fixed inset-0 z-50 overflow-y-auto bg-void select-none pt-safe pb-safe">
      {/* Háttér fényfoltok */}
      <div className="pointer-events-none fixed -top-40 -left-32 w-[520px] h-[520px] rounded-full bg-accent-blue/20 blur-[120px]" />
      <div className="pointer-events-none fixed bottom-[-180px] left-[30%] w-[460px] h-[460px] rounded-full bg-accent-cyan/10 blur-[120px]" />
      <div className="pointer-events-none fixed top-1/3 -right-40 w-[420px] h-[420px] rounded-full bg-accent-indigo/15 blur-[120px]" />

      <div className="relative min-h-full w-full max-w-[1200px] mx-auto flex flex-col lg:flex-row items-center justify-center gap-8 lg:gap-20 px-5 py-8 sm:px-10 lg:py-12">
        {/* Márka panel */}
        <section className="w-full lg:flex-1 max-w-[520px] flex flex-col items-center lg:items-start text-center lg:text-left">
          <div className="relative mb-5 lg:mb-8">
            <div className="absolute inset-0 rounded-full bg-accent-grad blur-2xl opacity-60" />
            <div className="relative w-16 h-16 lg:w-24 lg:h-24 rounded-full bg-accent-grad text-on-accent flex items-center justify-center text-3xl lg:text-5xl font-black shadow-[0_10px_40px_-8px_rgb(var(--accent-blue)/0.8)]">
              S
            </div>
          </div>
          <h1 className="text-4xl lg:text-6xl font-black tracking-tight text-fg leading-none">SharkVoic</h1>
          <p className="mt-3 lg:mt-5 text-sm lg:text-lg text-fg-muted max-w-[420px]">
            Hang, chat és játékok egy helyen – a baráti társaságod saját szervere.
          </p>
          <ul className="hidden sm:flex mt-8 lg:mt-10 flex-col gap-3 w-full max-w-[420px]">
            {[
              { Icon: Volume2, title: 'Kristálytiszta hang', sub: 'Hangcsatornák, képernyőmegosztás, hívások' },
              { Icon: MessageSquare, title: 'Chat csatornák', sub: 'Reakciók, képek, kódrészletek, említések' },
              { Icon: Gamepad2, title: 'Közös játékok', sub: 'MiskolcEmpire, Phobia, Sakk, Kaszinó' }
            ].map(({ Icon, title, sub }) => (
              <li key={title} className="flex items-center gap-3.5 p-3 rounded-2xl bg-surface-1/40 border border-white/[0.06] backdrop-blur text-left">
                <span className="w-10 h-10 shrink-0 rounded-xl bg-accent-blue/15 border border-accent-blue/30 text-accent-cyan flex items-center justify-center">
                  <Icon className="w-5 h-5" />
                </span>
                <span className="min-w-0">
                  <span className="block text-sm font-semibold text-fg">{title}</span>
                  <span className="block text-xs text-fg-muted">{sub}</span>
                </span>
              </li>
            ))}
          </ul>
        </section>

        {/* Auth kártya */}
        <section
          className="w-full max-w-[440px] p-6 sm:p-8 rounded-3xl bg-surface-1/60 backdrop-blur-xl border border-white/[0.08] shadow-[0_30px_80px_-20px_rgb(var(--bg-void)/0.9),0_0_60px_-20px_rgb(var(--accent-blue)/0.35)]"
        >
          <div className="flex items-center gap-3.5 mb-6">
            {username.trim() ? (
              <Avatar username={username.trim()} avatarColor={selectedColor} size="lg" />
            ) : (
              <div className="w-11 h-11 rounded-full flex items-center justify-center text-xl border border-white/20 shrink-0" style={{ backgroundColor: selectedColor }}>🦈</div>
            )}
            <div className="min-w-0">
              <h2 className="text-xl font-bold text-fg leading-tight">
                {mode === 'login' ? 'Üdvözlünk újra!' : mode === 'register' ? 'Fiók regisztráció' : 'Vendég belépés'}
              </h2>
              <p className="text-[13px] text-fg-muted mt-0.5">
                {mode === 'login'
                  ? 'Jelentkezz be a meglévő fiókoddal'
                  : mode === 'register'
                  ? 'Hozz létre egy biztonságos saját fiókot'
                  : 'Lépj be gyorsan jelszó nélkül'}
              </p>
            </div>
          </div>

          {mode !== 'guest' && (
            <div className="mb-5">
              <Segmented
                label="Belépés módja"
                value={mode}
                onChange={switchMode}
                options={[{ value: 'login', label: 'Bejelentkezés' }, { value: 'register', label: 'Regisztráció' }]}
              />
            </div>
          )}

          {displayError && (
            <div className="mb-4 p-3 rounded-xl bg-danger/10 border border-danger/35 text-danger text-xs font-semibold flex items-center gap-2" role="alert">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span className="min-w-0 break-words">{displayError}</span>
            </div>
          )}

          <form onSubmit={handleSubmit} className="space-y-4">
            <div>
              <label htmlFor="login-username" className={labelCls}>Felhasználónév</label>
              <div className="relative">
                <User className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-faint pointer-events-none" />
                <input
                  id="login-username"
                  type="text"
                  value={username}
                  onChange={(e) => {
                    setUsername(e.target.value);
                    setLocalError('');
                  }}
                  placeholder="Pl. Alex, GamerGabi..."
                  autoFocus
                  className={inputCls}
                />
              </div>
            </div>

            {mode !== 'guest' && (
              <div>
                <label htmlFor="login-password" className={labelCls}>Jelszó</label>
                <div className="relative">
                  <Lock className="absolute left-4 top-1/2 -translate-y-1/2 w-4 h-4 text-fg-faint pointer-events-none" />
                  <input
                    id="login-password"
                    type={showPassword ? 'text' : 'password'}
                    value={password}
                    onChange={(e) => {
                      setPassword(e.target.value);
                      setLocalError('');
                    }}
                    placeholder={mode === 'register' ? 'Legalább 4 karakter...' : 'Jelszavad...'}
                    className={inputCls}
                  />
                  <button
                    type="button"
                    aria-label={showPassword ? 'Jelszó elrejtése' : 'Jelszó mutatása'}
                    onClick={() => setShowPassword(!showPassword)}
                    className="absolute right-1 top-0 h-full px-3 flex items-center text-fg-muted hover:text-fg transition cursor-pointer"
                  >
                    {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                  </button>
                </div>
              </div>
            )}

            {mode !== 'login' && (
              <div>
                <span className={labelCls}>Profil szín</span>
                <div className="flex flex-wrap items-center gap-2.5 py-1">
                  {AVATAR_COLORS.map((color) => (
                    <button
                      key={color}
                      type="button"
                      aria-label={`Profil szín ${color}`}
                      aria-pressed={selectedColor === color}
                      onClick={() => setSelectedColor(color)}
                      className={`w-8 h-8 rounded-full transition-transform cursor-pointer ${
                        selectedColor === color
                          ? 'scale-110 ring-2 ring-fg ring-offset-2 ring-offset-surface-1'
                          : 'hover:scale-110 opacity-75 hover:opacity-100'
                      }`}
                      style={{ backgroundColor: color }}
                    />
                  ))}
                </div>
              </div>
            )}

            <Button type="submit" className="w-full h-12 mt-2 text-[15px]">
              {mode === 'login' ? <LogIn className="w-4 h-4" /> : mode === 'register' ? <UserPlus className="w-4 h-4" /> : <ArrowRight className="w-4 h-4" />}
              <span>{mode === 'login' ? 'Bejelentkezés' : mode === 'register' ? 'Fiók létrehozása' : 'Belépés Vendégként'}</span>
            </Button>


            <button
              type="button"
              onClick={() => switchMode(mode === 'guest' ? 'login' : 'guest')}
              className="w-full text-center text-[13px] font-semibold text-accent-cyan hover:text-accent-ice transition cursor-pointer"
            >
              {mode === 'guest' ? '← Vissza a jelszavas bejelentkezéshez' : 'Vagy folytatás jelszó nélkül, vendégként →'}
            </button>
          </form>

          <div className="mt-6 pt-4 border-t border-line text-center text-[11px] text-fg-faint flex items-center justify-center gap-2">
            <Shield className="w-3.5 h-3.5 text-online" />
            <span>Biztonságos kapcsolat és titkosított jelszavak</span>
          </div>
        </section>
      </div>
    </div>
  );
}
