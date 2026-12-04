import { useRef } from 'react';
import {
  Crosshair,
  Heart,
  Pause,
  RotateCw,
  Shield,
  Sparkles,
  Swords,
  Wind,
  Zap,
} from 'lucide-react';
import { CHARACTERS, WEAPONS } from '../game/config';
import { BattleRoyaleEngine } from '../game/engine';
import { HudSnapshot } from '../game/types';

interface GameHUDProps {
  hud: HudSnapshot;
  showTouchControls: boolean;
  engineRef: React.RefObject<BattleRoyaleEngine | null>;
  onPause: () => void;
}

export function GameHUD({ hud, showTouchControls, engineRef, onPause }: GameHUDProps) {
  const firePointerIdRef = useRef<number | null>(null);
  const fireLastPosRef = useRef<{ x: number; y: number }>({ x: 0, y: 0 });

  const activeChar = CHARACTERS[hud.characterId];
  const skillReady = hud.skillCooldown <= 0.05;
  const activeSlot = hud.slots[hud.activeSlot] || hud.slots[0];

  const handleFirePointerDown = (e: React.PointerEvent<HTMLButtonElement>) => {
    e.stopPropagation();
    e.preventDefault();
    firePointerIdRef.current = e.pointerId;
    fireLastPosRef.current = { x: e.clientX, y: e.clientY };
    try {
      e.currentTarget.setPointerCapture(e.pointerId);
    } catch {
      // ignore
    }
    engineRef.current?.setTouchFiring(true);
  };

  const handleFirePointerMove = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (firePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    const dx = e.clientX - fireLastPosRef.current.x;
    const dy = e.clientY - fireLastPosRef.current.y;
    fireLastPosRef.current = { x: e.clientX, y: e.clientY };
    engineRef.current?.applyFireDragAim(dx, dy);
  };

  const handleFirePointerUp = (e: React.PointerEvent<HTMLButtonElement>) => {
    if (firePointerIdRef.current !== e.pointerId) return;
    e.stopPropagation();
    firePointerIdRef.current = null;
    engineRef.current?.setTouchFiring(false);
  };

  const formatTimer = (sec: number) => {
    const m = Math.floor(sec / 60);
    const s = sec % 60;
    return `${m}:${s.toString().padStart(2, '0')}`;
  };

  return (
    <div className="pointer-events-none fixed inset-0 z-20 select-none overflow-hidden">
      {/* Top-Right Status Cluster: Alive · Kills · Zone · Pause */}
      <div className="absolute top-3 right-3 flex flex-col items-end gap-2 sm:top-4 sm:right-4">
        <div className="flex items-center gap-2">
          <div className="flex items-center gap-3 rounded-lg border border-slate-700/80 bg-[#0e1318]/90 px-3 py-1.5 text-xs font-semibold text-slate-200">
            <span className="flex items-center gap-1.5">
              <span className="text-slate-400">ALIVE</span>
              <span className="font-mono-num text-sm font-bold text-white">
                {hud.aliveCount}
              </span>
            </span>
            <span aria-hidden="true" className="text-slate-700">
              /
            </span>
            <span className="flex items-center gap-1.5">
              <span className="text-slate-400">KILLS</span>
              <span className="font-mono-num text-sm font-bold text-amber-400">
                {hud.kills}
              </span>
            </span>
            <span aria-hidden="true" className="hidden text-slate-700 sm:inline">
              ·
            </span>
            <span
              className={`hidden items-center gap-1.5 sm:flex ${
                hud.outsideZone || hud.zoneShrinking ? 'text-red-400' : 'text-sky-400'
              }`}
            >
              <span>{hud.zoneShrinking ? 'CLOSING' : `ZONE ${hud.zonePhase}`}</span>
              <span className="font-mono-num font-bold">{formatTimer(hud.zoneTimer)}</span>
            </span>
          </div>

          <button
            type="button"
            onClick={onPause}
            aria-label="Pause game"
            className="pointer-events-auto flex h-10 w-10 items-center justify-center rounded-lg border border-slate-700/80 bg-[#0e1318]/90 text-slate-200 transition-colors hover:border-slate-500 hover:text-white active:scale-95"
          >
            <Pause className="h-4 w-4" />
          </button>
        </div>

        {/* Mobile compact Zone countdown below minimap-free right side */}
        <div
          className={`flex items-center gap-1.5 rounded-md border px-2.5 py-0.5 text-[11px] font-semibold sm:hidden ${
            hud.outsideZone
              ? 'border-red-500/70 bg-red-950/90 text-red-200'
              : hud.zoneShrinking
                ? 'border-red-500/50 bg-[#0e1318]/90 text-red-400'
                : 'border-slate-700/70 bg-[#0e1318]/90 text-sky-300'
          }`}
        >
          <span>
            {hud.outsideZone
              ? 'OUTSIDE SAFE ZONE'
              : hud.zoneShrinking
                ? 'STORM CLOSING'
                : `ZONE ${hud.zonePhase}`}
          </span>
          <span className="font-mono-num font-bold">{formatTimer(hud.zoneTimer)}</span>
        </div>

        {/* Live Kill Feed */}
        {hud.killFeed.length > 0 && (
          <div className="flex flex-col items-end gap-1">
            {hud.killFeed.slice(0, 3).map((item) => (
              <div
                key={item.id}
                className={`rounded-md border px-2.5 py-1 text-[11px] font-medium ${
                  item.isPlayerInvolved
                    ? 'border-amber-500/50 bg-[#171c24]/92 text-amber-200'
                    : 'border-slate-800 bg-[#0e1318]/82 text-slate-300'
                }`}
              >
                <span className="font-semibold text-white">{item.killer}</span>
                <span className="mx-1.5 text-slate-400">
                  [{item.weapon}
                  {item.isHeadshot ? ' · CRIT' : ''}]
                </span>
                <span className="text-red-300">{item.victim}</span>
              </div>
            ))}
          </div>
        )}
      </div>

      {/* Center Status Banner / Outside Zone Alert */}
      <div className="absolute top-16 left-1/2 flex -translate-x-1/2 flex-col items-center gap-1.5">
        {hud.bannerMessage && (
          <div className="rounded-lg border border-amber-500/50 bg-[#0e1318]/90 px-4 py-1.5 font-display text-sm font-bold tracking-wider text-amber-300 uppercase sm:text-base whitespace-nowrap">
            {hud.bannerMessage}
          </div>
        )}
        {hud.outsideZone && hud.phase === 'combat' && (
          <div className="hidden rounded-md border border-red-500/60 bg-red-950/90 px-3 py-1 text-xs font-bold tracking-wide text-red-200 sm:block whitespace-nowrap">
            OUTSIDE SAFE ZONE — TAKING STORM DAMAGE
          </div>
        )}
      </div>

      {/* Parachute Drop CTA during Plane Flight */}
      {hud.phase === 'plane' && (
        <div className="absolute bottom-24 left-1/2 -translate-x-1/2">
          <button
            type="button"
            onClick={() => engineRef.current?.dropFromPlane()}
            className="pointer-events-auto flex min-h-[52px] items-center gap-2 rounded-xl border border-amber-300/60 bg-amber-500 px-7 py-3 font-display text-xl font-extrabold tracking-wider text-slate-950 shadow-xl transition-transform hover:bg-amber-400 active:scale-95 whitespace-nowrap"
          >
            <span>JUMP NOW</span>
          </button>
        </div>
      )}

      {/* One-Tap Ground Weapon Swap Prompt */}
      {hud.nearbyWeapon && hud.phase === 'combat' && (
        <div className="absolute bottom-32 left-1/2 -translate-x-1/2 sm:bottom-28">
          <button
            type="button"
            onClick={() => engineRef.current?.pickupNearbyWeapon()}
            className="pointer-events-auto flex min-h-[44px] items-center gap-2 rounded-lg border border-amber-400/70 bg-[#121a24]/95 px-4 py-2 text-xs font-bold text-amber-300 shadow-lg active:scale-95 whitespace-nowrap"
          >
            <Crosshair className="h-4 w-4" />
            <span>
              Swap {hud.nearbyWeapon.name} ({hud.nearbyWeapon.category})
            </span>
            <span className="hidden font-mono-num text-slate-400 sm:inline">[F]</span>
          </button>
        </div>
      )}

      {/* Reloading / Healing Progress Strip */}
      {(hud.reloading || hud.healing) && hud.phase === 'combat' && (
        <div className="absolute bottom-28 left-1/2 w-44 -translate-x-1/2 rounded-lg border border-slate-700/80 bg-[#0e1318]/92 px-3 py-2 sm:bottom-24">
          <div className="flex items-center justify-between text-[11px] font-semibold">
            <span className={hud.healing ? 'text-emerald-400' : 'text-amber-300'}>
              {hud.healing ? 'APPLYING MEDKIT' : 'RELOADING'}
            </span>
            <span className="font-mono-num text-slate-300">
              {Math.round((hud.healing ? hud.healProgress : hud.reloadProgress) * 100)}%
            </span>
          </div>
          <div className="mt-1 h-1.5 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full rounded-full ${hud.healing ? 'bg-emerald-400' : 'bg-amber-400'}`}
              style={{
                width: `${Math.round((hud.healing ? hud.healProgress : hud.reloadProgress) * 100)}%`,
              }}
            />
          </div>
        </div>
      )}

      {/* Bottom-Center Health, Armor & Weapon Switcher Bar */}
      {hud.phase !== 'plane' && (
        <div className="absolute bottom-3 left-1/2 flex w-[min(92vw,360px)] -translate-x-1/2 flex-col gap-2 sm:bottom-4 sm:w-[400px]">
          {/* HP & Armor Meter */}
          <div className="rounded-lg border border-slate-700/80 bg-[#0e1318]/90 px-3 py-2">
            <div className="mb-1 flex items-center justify-between text-[11px] font-semibold">
              <span className="flex items-center gap-2">
                <span className="text-slate-300">HP</span>
                <span
                  className={`font-mono-num text-xs font-bold ${
                    hud.hp <= 30 ? 'text-red-400' : 'text-emerald-400'
                  }`}
                >
                  {hud.hp}/{hud.maxHp}
                </span>
              </span>
              <span className="flex items-center gap-2 text-slate-400">
                <span>
                  VEST <strong className="font-mono-num text-sky-300">{hud.armor}</strong>
                </span>
                {hud.helmetTier > 0 && (
                  <span>
                    · HELM <strong className="font-mono-num text-sky-200">L{hud.helmetTier}</strong>
                  </span>
                )}
              </span>
            </div>
            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-800">
              <div
                className={`h-full transition-all duration-100 ${
                  hud.hp <= 30 ? 'bg-red-500' : 'bg-emerald-500'
                }`}
                style={{ width: `${Math.max(0, Math.min(100, (hud.hp / hud.maxHp) * 100))}%` }}
              />
            </div>
            {hud.armor > 0 && (
              <div className="mt-1 h-1 w-full overflow-hidden rounded-full bg-slate-800">
                <div
                  className="h-full bg-sky-400"
                  style={{ width: `${Math.min(100, hud.armor)}%` }}
                />
              </div>
            )}
          </div>

          {/* Weapon Slots (Slot 1, Slot 2, Melee) */}
          <div className="grid grid-cols-3 gap-1.5">
            {([0, 1, 2] as const).map((slotIdx) => {
              const slot = hud.slots[slotIdx];
              const isSelected = hud.activeSlot === slotIdx;
              const wCfg = slot ? WEAPONS[slot.weaponId] : null;
              return (
                <button
                  key={slotIdx}
                  type="button"
                  disabled={!slot}
                  onClick={() => engineRef.current?.selectSlot(slotIdx)}
                  className={`pointer-events-auto flex min-h-[46px] flex-col justify-between rounded-lg border px-2.5 py-1.5 text-left transition-colors ${
                    isSelected
                      ? 'border-amber-400 bg-[#1a2430]/95 text-white'
                      : slot
                        ? 'border-slate-700/80 bg-[#0e1318]/88 text-slate-300 hover:border-slate-500'
                        : 'border-slate-800/70 bg-[#0e1318]/50 text-slate-600'
                  }`}
                >
                  <div className="flex items-center justify-between text-[10px] font-bold">
                    <span className="truncate">{wCfg ? wCfg.name : 'Empty Slot'}</span>
                    <span className="font-mono-num text-slate-500">{slotIdx + 1}</span>
                  </div>
                  <div className="font-mono-num text-[11px] font-bold">
                    {slot ? (
                      slot.weaponId === 'melee' ? (
                        <span className="inline-flex items-center gap-1 text-slate-300">
                          <Swords className="h-3 w-3" /> Blade
                        </span>
                      ) : (
                        <span>
                          <span className="text-amber-300">{slot.ammoInMag}</span>
                          <span className="text-slate-500">/{slot.reserveAmmo}</span>
                        </span>
                      )
                    ) : (
                      <span>—</span>
                    )}
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}

      {/* Desktop Quick Action Key Dock (Bottom-Right when Touch HUD is hidden) */}
      {!showTouchControls && hud.phase === 'combat' && (
        <div className="absolute right-4 bottom-4 flex items-center gap-2">
          <button
            type="button"
            onClick={() => engineRef.current?.deployShield()}
            disabled={hud.shieldCharges <= 0}
            className="pointer-events-auto flex min-h-[54px] min-w-[68px] flex-col items-center justify-center rounded-lg border border-cyan-500/60 bg-[#0e1820]/90 px-2.5 py-1.5 text-cyan-300 transition-colors hover:bg-cyan-950/80 disabled:opacity-40"
          >
            <Shield className="h-4 w-4" />
            <span className="mt-0.5 font-mono-num text-xs font-bold">
              {hud.shieldCharges} · E
            </span>
          </button>

          <button
            type="button"
            onClick={() => engineRef.current?.useSkill()}
            disabled={!skillReady}
            className="pointer-events-auto flex min-h-[54px] min-w-[74px] flex-col items-center justify-center rounded-lg border border-amber-500/60 bg-[#1a1710]/90 px-2.5 py-1.5 text-amber-300 transition-colors hover:bg-amber-950/70 disabled:opacity-50"
          >
            <Zap className="h-4 w-4" />
            <span className="mt-0.5 font-mono-num text-xs font-bold">
              {skillReady ? 'Q' : `${Math.ceil(hud.skillCooldown)}s`}
            </span>
          </button>

          <button
            type="button"
            onClick={() => engineRef.current?.useMedkit()}
            disabled={hud.medkits <= 0 || hud.hp >= hud.maxHp}
            className="pointer-events-auto flex min-h-[54px] min-w-[68px] flex-col items-center justify-center rounded-lg border border-emerald-500/60 bg-[#0d1c16]/90 px-2.5 py-1.5 text-emerald-300 transition-colors hover:bg-emerald-950/70 disabled:opacity-40"
          >
            <Heart className="h-4 w-4" />
            <span className="mt-0.5 font-mono-num text-xs font-bold">{hud.medkits} · H</span>
          </button>

          <button
            type="button"
            onClick={() => engineRef.current?.reload()}
            disabled={activeSlot.weaponId === 'melee' || hud.reloading}
            className="pointer-events-auto flex min-h-[54px] min-w-[60px] flex-col items-center justify-center rounded-lg border border-slate-600/80 bg-[#0e1318]/90 px-2.5 py-1.5 text-slate-200 transition-colors hover:border-slate-400 disabled:opacity-40"
          >
            <RotateCw className="h-4 w-4" />
            <span className="mt-0.5 font-mono-num text-xs font-bold">R</span>
          </button>
        </div>
      )}

      {/* MOBILE TOUCH HUD LAYER */}
      {showTouchControls && hud.phase === 'combat' && (
        <>
          {/* Dynamic Floating Virtual Thumbstick Visual (Left Half) */}
          {hud.joystickActive ? (
            <div className="pointer-events-none fixed inset-0">
              <div
                className="absolute h-28 w-28 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-slate-200/40 bg-slate-950/35"
                style={{ left: hud.joystickOriginX, top: hud.joystickOriginY }}
              />
              <div
                className="absolute h-12 w-12 -translate-x-1/2 -translate-y-1/2 rounded-full border-2 border-amber-300 bg-amber-500/80"
                style={{ left: hud.joystickKnobX, top: hud.joystickKnobY }}
              />
            </div>
          ) : (
            <div className="pointer-events-none absolute bottom-10 left-6 flex h-24 w-24 items-center justify-center rounded-full border border-dashed border-slate-400/35 bg-[#0e1318]/35">
              <span className="text-[10px] font-bold tracking-wider text-slate-300/60">
                MOVE
              </span>
            </div>
          )}

          {/* Left-Side Quick Medkit & Sprint Buttons */}
          <div className="absolute bottom-36 left-4 flex flex-col gap-2.5">
            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                engineRef.current?.toggleSprint();
              }}
              aria-label="Toggle sprint"
              className={`pointer-events-auto flex h-12 w-12 flex-col items-center justify-center rounded-full border-2 text-[10px] font-bold transition-transform active:scale-90 ${
                hud.sprinting
                  ? 'border-amber-400 bg-amber-500/85 text-slate-950'
                  : 'border-slate-600 bg-[#0e1318]/88 text-slate-200'
              }`}
            >
              <Wind className="h-4 w-4" />
              <span>RUN</span>
            </button>

            <button
              type="button"
              onPointerDown={(e) => {
                e.stopPropagation();
                engineRef.current?.useMedkit();
              }}
              disabled={hud.medkits <= 0}
              aria-label="Use medkit"
              className="pointer-events-auto flex h-13 w-13 flex-col items-center justify-center rounded-full border-2 border-emerald-400/80 bg-[#0d1f18]/90 text-emerald-300 transition-transform active:scale-90 disabled:opacity-40"
            >
              <Heart className="h-4 w-4" />
              <span className="font-mono-num text-[11px] font-bold">{hud.medkits}</span>
            </button>
          </div>

          {/* Right-Side Ergonomic Combat Action Arc */}
          <div className="absolute right-4 bottom-6 flex items-end gap-3">
            {/* Inner Utility Column: Shield (Gloo-Wall), Character Skill, Reload */}
            <div className="flex flex-col items-center gap-2.5">
              {/* Reload */}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  engineRef.current?.reload();
                }}
                aria-label="Reload weapon"
                className="pointer-events-auto flex h-12 w-12 items-center justify-center rounded-full border-2 border-slate-500 bg-[#101822]/90 text-slate-100 active:scale-90"
              >
                <RotateCw className={`h-5 w-5 ${hud.reloading ? 'animate-spin text-amber-400' : ''}`} />
              </button>

              {/* Character Active Skill */}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  engineRef.current?.useSkill();
                }}
                disabled={!skillReady}
                aria-label={`Activate ${activeChar.skillName}`}
                className="pointer-events-auto flex h-14 w-14 flex-col items-center justify-center rounded-full border-2 bg-[#141b24]/92 text-white transition-transform active:scale-90 disabled:opacity-55"
                style={{ borderColor: skillReady ? activeChar.accentColor : '#475569' }}
              >
                <Sparkles
                  className="h-4 w-4"
                  style={{ color: skillReady ? activeChar.accentColor : '#94a3b8' }}
                />
                <span className="font-mono-num text-[10px] font-bold">
                  {skillReady ? 'SKILL' : `${Math.ceil(hud.skillCooldown)}s`}
                </span>
              </button>

              {/* Gloo-Wall Energy Cover Shield */}
              <button
                type="button"
                onPointerDown={(e) => {
                  e.stopPropagation();
                  engineRef.current?.deployShield();
                }}
                disabled={hud.shieldCharges <= 0}
                aria-label="Deploy energy cover shield"
                className="pointer-events-auto flex h-15 w-15 flex-col items-center justify-center rounded-full border-2 border-cyan-400 bg-[#0b2330]/92 text-cyan-200 shadow-lg active:scale-90 disabled:opacity-40"
              >
                <Shield className="h-5 w-5" />
                <span className="font-mono-num text-[11px] font-bold">
                  WALL {hud.shieldCharges}
                </span>
              </button>
            </div>

            {/* Primary Drag-Aimable Fire Button */}
            <button
              type="button"
              onPointerDown={handleFirePointerDown}
              onPointerMove={handleFirePointerMove}
              onPointerUp={handleFirePointerUp}
              onPointerCancel={handleFirePointerUp}
              aria-label="Fire and drag to aim"
              className="pointer-events-auto mb-2 flex h-22 w-22 flex-col items-center justify-center rounded-full border-4 border-amber-300 bg-amber-500/90 text-slate-950 shadow-xl active:scale-95"
            >
              <Crosshair className="h-8 w-8 stroke-[2.5]" />
              <span className="font-display text-sm font-extrabold tracking-wider">FIRE</span>
            </button>
          </div>
        </>
      )}
    </div>
  );
}
