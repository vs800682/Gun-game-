import { useEffect, useState } from 'react';
import { Crosshair, Play, Settings, Shield, Trophy } from 'lucide-react';
import {
  CHARACTERS,
  CHARACTER_LIST,
  LOBBY_BACKDROP_URL,
  PRIMARY_WEAPONS,
  WEAPONS,
  getRankForPoints,
} from '../game/config';
import { soundEngine } from '../game/audio';
import { CharacterId, PlayerProfile, PrimaryWeaponId } from '../game/types';

interface LobbyScreenProps {
  selectedChar: CharacterId;
  selectedWeapon: PrimaryWeaponId;
  profile: PlayerProfile;
  settingsOpen: boolean;
  onSelectChar: (id: CharacterId) => void;
  onSelectWeapon: (id: PrimaryWeaponId) => void;
  onOpenSettings: () => void;
  onStartMatch: () => void;
}

export function LobbyScreen({
  selectedChar,
  selectedWeapon,
  profile,
  settingsOpen,
  onSelectChar,
  onSelectWeapon,
  onOpenSettings,
  onStartMatch,
}: LobbyScreenProps) {
  const [backdropError, setBackdropError] = useState(false);
  const [brokenPortraits, setBrokenPortraits] = useState<Record<string, boolean>>({});
  const rank = getRankForPoints(profile.rankPoints);
  const activeChar = CHARACTERS[selectedChar];
  const activeWeapon = WEAPONS[selectedWeapon];

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if (settingsOpen) return;
      if (e.code === 'Enter' || e.code === 'Space') {
        e.preventDefault();
        soundEngine.unlock();
        soundEngine.playUiClick();
        onStartMatch();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [settingsOpen, onStartMatch]);

  return (
    <div className="relative flex h-full w-full flex-col overflow-hidden bg-[#0e1318] text-slate-100">
      {/* Full-bleed atmospheric island key-art backdrop */}
      {!backdropError ? (
        <img
          src={LOBBY_BACKDROP_URL}
          alt="Sunbreak Royale coastal tactical island outpost at golden sunset"
          referrerPolicy="no-referrer"
          onError={() => setBackdropError(true)}
          className="pointer-events-none absolute inset-0 h-full w-full object-cover object-center opacity-70"
        />
      ) : (
        <div
          className="pointer-events-none absolute inset-0"
          style={{
            background:
              'radial-gradient(circle at 75% 25%, rgba(245,158,11,0.22), transparent 52%), linear-gradient(180deg, #1b2c38 0%, #0e1318 100%)',
          }}
        />
      )}

      {/* Measured contrast scrims preserving calm upper-left space */}
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-r from-[#0c1117]/92 via-[#0c1117]/65 to-[#0c1117]/80" />
      <div className="pointer-events-none absolute inset-0 bg-gradient-to-t from-[#0b1015] via-transparent to-[#0b1015]/55" />

      {/* Content Container */}
      <div className="relative z-10 mx-auto flex h-full w-full max-w-6xl flex-col justify-between px-4 py-4 sm:px-6 sm:py-5 lg:px-8">
        {/* Top Row: Bespoke SVG Brand Lockup + Career Rank/Kills + Settings */}
        <div className="flex items-start justify-between gap-4">
          <div className="flex flex-col">
            <svg
              viewBox="0 0 340 58"
              className="h-10 w-auto sm:h-12"
              role="img"
              aria-label="Sunbreak Royale"
            >
              <defs>
                <linearGradient id="sunbreakGrad" x1="0" y1="0" x2="1" y2="1">
                  <stop offset="0%" stopColor="#fde68a" />
                  <stop offset="55%" stopColor="#f59e0b" />
                  <stop offset="100%" stopColor="#ea580c" />
                </linearGradient>
              </defs>
              {/* Horizon emblem */}
              <path
                d="M6 40 H44 M11 33 A14 14 0 0 1 39 33"
                stroke="url(#sunbreakGrad)"
                strokeWidth="3.5"
                strokeLinecap="round"
                fill="none"
              />
              <path
                d="M25 11 V17 M12 18 L16 22 M38 18 L34 22"
                stroke="#fbbf24"
                strokeWidth="2.5"
                strokeLinecap="round"
              />
              <text
                x="56"
                y="37"
                fill="#f8fafc"
                fontFamily="Barlow Condensed, sans-serif"
                fontWeight="800"
                fontSize="38"
                letterSpacing="2.5"
              >
                SUNBREAK
              </text>
              <text
                x="236"
                y="37"
                fill="url(#sunbreakGrad)"
                fontFamily="Barlow Condensed, sans-serif"
                fontWeight="700"
                fontSize="24"
                letterSpacing="3"
              >
                ROYALE
              </text>
            </svg>
            <div className="mt-1 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs font-medium text-slate-300 sm:text-sm">
              <span className="inline-flex items-center gap-1.5 font-semibold" style={{ color: rank.color }}>
                <Trophy className="h-3.5 w-3.5" />
                {rank.label}
              </span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="font-mono-num text-slate-200">{profile.rankPoints} RP</span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="font-mono-num text-slate-300">{profile.totalKills} Kills</span>
              <span aria-hidden="true" className="text-slate-600">
                ·
              </span>
              <span className="font-mono-num text-slate-300">{profile.totalWins} Wins</span>
            </div>
          </div>

          <button
            type="button"
            onClick={() => {
              soundEngine.unlock();
              soundEngine.playUiClick();
              onOpenSettings();
            }}
            className="flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-700/80 bg-[#121922]/90 px-4 py-2 text-sm font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:text-white whitespace-nowrap shrink-0"
          >
            <Settings className="h-4 w-4 text-amber-400" />
            <span className="hidden sm:inline">Settings</span>
          </button>
        </div>

        {/* Main Loadout Area (Scrollable gracefully on short landscape phones) */}
        <div className="my-auto grid min-h-0 grid-cols-1 gap-4 overflow-y-auto py-3 lg:grid-cols-12 lg:items-end lg:gap-6">
          {/* Left Column: Character Selector */}
          <section className="flex flex-col gap-3 lg:col-span-6">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-lg font-bold tracking-wider text-slate-200 uppercase">
                Select Operative
              </h2>
              <span className="text-xs text-slate-400">
                Active Skill · {activeChar.cooldown}s cooldown
              </span>
            </div>

            <div className="grid grid-cols-3 gap-2.5 sm:gap-3">
              {CHARACTER_LIST.map((char) => {
                const selected = char.id === selectedChar;
                const portraitBroken = brokenPortraits[char.id];
                return (
                  <button
                    key={char.id}
                    type="button"
                    onClick={() => {
                      soundEngine.unlock();
                      soundEngine.playUiClick();
                      onSelectChar(char.id);
                    }}
                    className={`group relative flex flex-col overflow-hidden rounded-xl border text-left transition-all ${
                      selected
                        ? 'border-amber-400 bg-[#16202b]/95 shadow-lg shadow-amber-500/10'
                        : 'border-slate-700/70 bg-[#111821]/85 hover:border-slate-500'
                    }`}
                  >
                    <div className="relative aspect-[4/3] w-full overflow-hidden bg-slate-900 sm:aspect-square">
                      {!portraitBroken ? (
                        <img
                          src={char.portraitUrl}
                          alt={`${char.name} — ${char.role}`}
                          referrerPolicy="no-referrer"
                          onError={() =>
                            setBrokenPortraits((prev) => ({ ...prev, [char.id]: true }))
                          }
                          className="h-full w-full object-cover object-top transition-transform duration-200 group-hover:scale-105"
                        />
                      ) : (
                        <div className="flex h-full w-full items-center justify-center bg-slate-800">
                          <Shield className="h-8 w-8" style={{ color: char.accentColor }} />
                        </div>
                      )}
                      <div className="pointer-events-none absolute inset-x-0 bottom-0 h-12 bg-gradient-to-t from-[#111821] to-transparent" />
                    </div>
                    <div className="p-2.5 sm:p-3">
                      <div className="flex items-center justify-between gap-1">
                        <span className="font-display text-lg leading-none font-bold text-white sm:text-xl">
                          {char.name}
                        </span>
                      </div>
                      <div className="mt-1 truncate text-xs text-slate-400">
                        {char.role} ·{' '}
                        <span style={{ color: char.accentColor }}>{char.skillName}</span>
                      </div>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Active Skill Detail Strip */}
            <div className="rounded-xl border border-slate-800 bg-[#101720]/90 px-4 py-3">
              <div className="flex items-center justify-between gap-2 text-xs font-semibold">
                <span style={{ color: activeChar.accentColor }}>
                  {activeChar.name} · {activeChar.skillName}
                </span>
                <span className="font-mono-num text-slate-400">
                  HP {activeChar.maxHp} · CD {activeChar.cooldown}s
                </span>
              </div>
              <p className="mt-1 text-xs leading-relaxed text-slate-300 sm:text-sm">
                {activeChar.skillDescription}
              </p>
            </div>
          </section>

          {/* Right Column: Weapon Loadout & Play CTA */}
          <section className="flex flex-col gap-3 lg:col-span-6">
            <div className="flex items-baseline justify-between">
              <h2 className="font-display text-lg font-bold tracking-wider text-slate-200 uppercase">
                Drop Weapon
              </h2>
              <span className="text-xs text-slate-400">
                {activeWeapon.category} · {activeWeapon.magSize} Mag
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-4 lg:grid-cols-2">
              {PRIMARY_WEAPONS.map((wId) => {
                const w = WEAPONS[wId];
                const selected = wId === selectedWeapon;
                return (
                  <button
                    key={wId}
                    type="button"
                    onClick={() => {
                      soundEngine.unlock();
                      soundEngine.playUiClick();
                      onSelectWeapon(wId);
                    }}
                    className={`flex min-h-[68px] flex-col justify-between rounded-xl border px-3.5 py-2.5 text-left transition-colors ${
                      selected
                        ? 'border-amber-400 bg-[#17212c]/95 text-white'
                        : 'border-slate-700/70 bg-[#111821]/85 text-slate-300 hover:border-slate-500'
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <span className="font-display text-lg leading-tight font-bold tracking-wide">
                        {w.name}
                      </span>
                      <Crosshair
                        className="h-3.5 w-3.5 shrink-0"
                        style={{ color: selected ? w.color : '#64748b' }}
                      />
                    </div>
                    <div className="mt-1 flex items-center justify-between text-xs text-slate-400">
                      <span>{w.category}</span>
                      <span className="font-mono-num text-slate-300">
                        {w.pellets > 1 ? `${w.damage}×${w.pellets}` : w.damage} DMG
                      </span>
                    </div>
                  </button>
                );
              })}
            </div>

            {/* Selected Weapon Stat Bars */}
            <div className="rounded-xl border border-slate-800 bg-[#101720]/90 px-4 py-3">
              <p className="text-xs text-slate-300">{activeWeapon.description}</p>
              <div className="mt-2.5 grid grid-cols-2 gap-x-5 gap-y-2">
                {[
                  { label: 'Damage', val: activeWeapon.statDamage },
                  { label: 'Fire Rate', val: activeWeapon.statRate },
                  { label: 'Range', val: activeWeapon.statRange },
                  { label: 'Mobility', val: activeWeapon.statMobility },
                ].map((stat) => (
                  <div key={stat.label}>
                    <div className="flex justify-between text-[11px] text-slate-400">
                      <span>{stat.label}</span>
                      <span className="font-mono-num text-slate-200">{stat.val}</span>
                    </div>
                    <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
                      <div
                        className="h-full rounded-full bg-amber-400 transition-transform duration-200"
                        style={{ width: `${stat.val}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>

            {/* Primary Play Button */}
            <button
              type="button"
              onClick={() => {
                soundEngine.unlock();
                soundEngine.playUiClick();
                onStartMatch();
              }}
              className="flex min-h-[54px] w-full items-center justify-center gap-2.5 rounded-xl bg-amber-500 px-6 py-3.5 font-display text-2xl font-extrabold tracking-wider text-slate-950 shadow-lg shadow-amber-500/20 transition-all hover:bg-amber-400 active:scale-[0.99] whitespace-nowrap"
            >
              <Play className="h-6 w-6 fill-slate-950" />
              <span>PLAY MATCH</span>
            </button>
          </section>
        </div>

        {/* Single flat control-hint line */}
        <footer className="flex items-center justify-between gap-4 border-t border-slate-800/70 pt-2.5 text-[11px] text-slate-400 sm:text-xs">
          <span className="truncate">
            Desktop: WASD Move · Mouse Aim/Fire · Space/E Shield · Q Skill · H Medkit · R Reload
          </span>
          <span className="hidden shrink-0 sm:inline">
            Mobile: Left Stick Move · Right Drag Aim &amp; Fire
          </span>
        </footer>
      </div>
    </div>
  );
}
