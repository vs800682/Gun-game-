/**
 * @license
 * SPDX-License-Identifier: Apache-2.0
 */

import { useCallback, useEffect, useRef, useState } from 'react';
import { GameHUD } from './components/GameHUD';
import { LobbyScreen } from './components/LobbyScreen';
import { MatchSummaryModal } from './components/MatchSummaryModal';
import { SettingsModal } from './components/SettingsModal';
import { soundEngine } from './game/audio';
import {
  loadProfile,
  loadSettings,
  saveProfile,
  saveSettings,
} from './game/config';
import { BattleRoyaleEngine } from './game/engine';
import {
  CharacterId,
  GameSettings,
  HudSnapshot,
  MatchSummary,
  PlayerProfile,
  PrimaryWeaponId,
  ScreenMode,
} from './game/types';

function detectTouchDevice(): boolean {
  if (typeof window === 'undefined') return false;
  return (
    'ontouchstart' in window ||
    navigator.maxTouchPoints > 0 ||
    window.matchMedia('(pointer: coarse)').matches
  );
}

export default function App() {
  const [screen, setScreen] = useState<ScreenMode>('LOBBY');
  const [selectedChar, setSelectedChar] = useState<CharacterId>('kestrel');
  const [selectedWeapon, setSelectedWeapon] = useState<PrimaryWeaponId>('ar');
  const [settings, setSettings] = useState<GameSettings>(() => {
    const loaded = loadSettings();
    soundEngine.setEnabled(loaded.soundEnabled);
    return loaded;
  });
  const [profile, setProfile] = useState<PlayerProfile>(() => loadProfile());
  const [settingsOpen, setSettingsOpen] = useState(false);
  const [matchKey, setMatchKey] = useState(0);
  const [hud, setHud] = useState<HudSnapshot | null>(null);
  const [summary, setSummary] = useState<MatchSummary | null>(null);
  const [isTouchDevice, setIsTouchDevice] = useState<boolean>(() => detectTouchDevice());

  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const engineRef = useRef<BattleRoyaleEngine | null>(null);
  const settingsRef = useRef<GameSettings>(settings);
  settingsRef.current = settings;

  // Detect touch dynamically if a user taps on a hybrid device
  useEffect(() => {
    const onTouchStart = () => setIsTouchDevice(true);
    window.addEventListener('touchstart', onTouchStart, { passive: true, once: true });
    return () => window.removeEventListener('touchstart', onTouchStart);
  }, []);

  const handleSettingsChange = useCallback((next: GameSettings) => {
    setSettings(next);
    saveSettings(next);
    soundEngine.setEnabled(next.soundEnabled);
    engineRef.current?.updateSettings(next);
  }, []);

  const startNewMatch = useCallback(() => {
    soundEngine.unlock();
    setSummary(null);
    setHud(null);
    setSettingsOpen(false);
    setMatchKey((k) => k + 1);
    setScreen('PLAYING');
  }, []);

  const returnToLobby = useCallback(() => {
    engineRef.current?.destroy();
    engineRef.current = null;
    setSummary(null);
    setHud(null);
    setSettingsOpen(false);
    setScreen('LOBBY');
  }, []);

  // Mount isolated 60fps Canvas Engine whenever a match starts
  useEffect(() => {
    if (screen === 'LOBBY') return;
    const canvas = canvasRef.current;
    if (!canvas) return;

    const engine = new BattleRoyaleEngine(
      canvas,
      selectedChar,
      selectedWeapon,
      settingsRef.current,
      {
        onHudUpdate: (snapshot) => {
          setHud(snapshot);
        },
        onMatchEnd: (matchSummary) => {
          setSummary(matchSummary);
          setScreen('SUMMARY');
          setProfile((prev) => {
            const updated: PlayerProfile = {
              rankPoints: Math.max(0, prev.rankPoints + matchSummary.rankPointsDelta),
              totalKills: prev.totalKills + matchSummary.kills,
              totalWins: prev.totalWins + (matchSummary.victory ? 1 : 0),
              matchesPlayed: prev.matchesPlayed + 1,
            };
            saveProfile(updated);
            return updated;
          });
        },
        onPauseRequest: () => {
          setScreen((curr) => {
            if (curr === 'PLAYING') {
              engine.setPaused(true);
              return 'PAUSED';
            }
            if (curr === 'PAUSED') {
              engine.setPaused(false);
              setSettingsOpen(false);
              return 'PLAYING';
            }
            return curr;
          });
        },
      }
    );

    engineRef.current = engine;
    engine.start();

    return () => {
      engine.destroy();
      if (engineRef.current === engine) {
        engineRef.current = null;
      }
    };
  }, [matchKey, selectedChar, selectedWeapon]);

  const handlePause = useCallback(() => {
    soundEngine.playUiClick();
    engineRef.current?.setPaused(true);
    setScreen('PAUSED');
  }, []);

  const handleResume = useCallback(() => {
    soundEngine.playUiClick();
    setSettingsOpen(false);
    engineRef.current?.setPaused(false);
    setScreen('PLAYING');
  }, []);

  const showTouchControls =
    settings.touchMode === 'on' || (settings.touchMode === 'auto' && isTouchDevice);

  return (
    <main className="relative h-screen w-screen overflow-hidden bg-[#0e1318]">
      {screen === 'LOBBY' && (
        <LobbyScreen
          selectedChar={selectedChar}
          selectedWeapon={selectedWeapon}
          profile={profile}
          settingsOpen={settingsOpen}
          onSelectChar={setSelectedChar}
          onSelectWeapon={setSelectedWeapon}
          onOpenSettings={() => setSettingsOpen(true)}
          onStartMatch={startNewMatch}
        />
      )}

      {screen !== 'LOBBY' && (
        <div className="game-touch-surface relative h-full w-full overflow-hidden">
          <canvas
            ref={canvasRef}
            className="block h-full w-full cursor-crosshair"
            aria-label="Sunbreak Royale tactical battle arena"
          />

          {hud && screen === 'PLAYING' && (
            <GameHUD
              hud={hud}
              showTouchControls={showTouchControls}
              engineRef={engineRef}
              onPause={handlePause}
            />
          )}

          {/* Pause Overlay Modal */}
          {screen === 'PAUSED' && !settingsOpen && (
            <div
              className="fixed inset-0 z-40 flex items-center justify-center bg-black/75 p-4"
              role="dialog"
              aria-modal="true"
              aria-label="Game Paused"
            >
              <div className="w-full max-w-sm rounded-2xl border border-slate-700/80 bg-[#121922] p-6 shadow-2xl">
                <h2 className="font-display text-3xl font-extrabold tracking-wide text-white">
                  MATCH PAUSED
                </h2>
                <p className="mt-1 text-xs text-slate-400">
                  Adjust sensitivity, toggle touch HUD, or jump right back in.
                </p>

                <div className="mt-5 flex flex-col gap-2.5">
                  <button
                    type="button"
                    onClick={handleResume}
                    className="min-h-[46px] rounded-xl bg-amber-500 px-5 py-2.5 font-display text-xl font-extrabold tracking-wider text-slate-950 transition-colors hover:bg-amber-400"
                  >
                    RESUME
                  </button>
                  <button
                    type="button"
                    onClick={() => setSettingsOpen(true)}
                    className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-800/80 px-5 py-2.5 text-sm font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:text-white"
                  >
                    Settings
                  </button>
                  <button
                    type="button"
                    onClick={startNewMatch}
                    className="min-h-[44px] rounded-xl border border-slate-700 bg-slate-800/60 px-5 py-2.5 text-sm font-semibold text-slate-300 transition-colors hover:border-slate-500 hover:text-white"
                  >
                    Restart Match
                  </button>
                  <button
                    type="button"
                    onClick={returnToLobby}
                    className="min-h-[44px] rounded-xl border border-red-900/60 bg-red-950/40 px-5 py-2.5 text-sm font-semibold text-red-300 transition-colors hover:bg-red-950/70"
                  >
                    Exit to Lobby
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Match Victory / Defeat Summary */}
          {screen === 'SUMMARY' && summary && (
            <MatchSummaryModal
              summary={summary}
              profile={profile}
              onPlayAgain={startNewMatch}
              onReturnLobby={returnToLobby}
            />
          )}
        </div>
      )}

      {/* Global Settings Modal */}
      {settingsOpen && (
        <SettingsModal
          settings={settings}
          onChange={handleSettingsChange}
          onClose={() => setSettingsOpen(false)}
        />
      )}
    </main>
  );
}
