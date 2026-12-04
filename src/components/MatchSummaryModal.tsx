import { Crosshair, RotateCcw, Shield, Trophy } from 'lucide-react';
import { CHARACTERS, getRankForPoints } from '../game/config';
import { MatchSummary, PlayerProfile } from '../game/types';

interface MatchSummaryModalProps {
  summary: MatchSummary;
  profile: PlayerProfile;
  onPlayAgain: () => void;
  onReturnLobby: () => void;
}

export function MatchSummaryModal({
  summary,
  profile,
  onPlayAgain,
  onReturnLobby,
}: MatchSummaryModalProps) {
  const rank = getRankForPoints(profile.rankPoints);
  const charCfg = CHARACTERS[summary.characterId];
  const mins = Math.floor(summary.survivalTime / 60);
  const secs = summary.survivalTime % 60;
  const survivalFormatted = `${mins}:${secs.toString().padStart(2, '0')}`;

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/82 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Match Summary"
    >
      <div className="w-full max-w-lg rounded-2xl border border-slate-700/80 bg-[#121922] p-6 shadow-2xl">
        {/* Outcome Header */}
        <div className="flex items-start justify-between gap-4 border-b border-slate-800 pb-5">
          <div>
            <div className="text-xs font-semibold tracking-wider text-slate-400 uppercase">
              {summary.victory
                ? 'Last Survivor Standing'
                : summary.killedBy
                  ? `Eliminated by ${summary.killedBy}`
                  : 'Match Complete'}
            </div>
            <h2
              className={`mt-1 font-display text-4xl leading-none font-extrabold tracking-wide sm:text-5xl ${
                summary.victory ? 'text-amber-400' : 'text-slate-100'
              }`}
            >
              {summary.victory ? 'BOOYAH! VICTORY' : `RANK #${summary.placement}`}
            </h2>
            <div className="mt-2 flex items-center gap-2 text-xs text-slate-400">
              <span>{charCfg.name}</span>
              <span aria-hidden="true">·</span>
              <span style={{ color: rank.color }}>{rank.label}</span>
              <span aria-hidden="true">·</span>
              <span
                className={`font-mono-num font-bold ${
                  summary.rankPointsDelta >= 0 ? 'text-emerald-400' : 'text-red-400'
                }`}
              >
                {summary.rankPointsDelta >= 0 ? '+' : ''}
                {summary.rankPointsDelta} RP
              </span>
            </div>
          </div>

          <div
            className={`flex h-14 w-14 shrink-0 items-center justify-center rounded-xl border ${
              summary.victory
                ? 'border-amber-400/60 bg-amber-500/15 text-amber-400'
                : 'border-slate-700 bg-slate-800/80 text-slate-300'
            }`}
          >
            {summary.victory ? (
              <Trophy className="h-7 w-7" />
            ) : (
              <Crosshair className="h-7 w-7" />
            )}
          </div>
        </div>

        {/* Performance Metrics Grid */}
        <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
          <div className="rounded-xl border border-slate-800 bg-[#0c1118] p-3.5">
            <div className="text-xs text-slate-400">Eliminations</div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-amber-400">
              {summary.kills}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0c1118] p-3.5">
            <div className="text-xs text-slate-400">Headshots</div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-red-400">
              {summary.headshots}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0c1118] p-3.5">
            <div className="text-xs text-slate-400">Damage</div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-white">
              {summary.damageDealt}
            </div>
          </div>

          <div className="rounded-xl border border-slate-800 bg-[#0c1118] p-3.5">
            <div className="text-xs text-slate-400">Survived</div>
            <div className="mt-1 font-mono-num text-2xl font-bold text-sky-300">
              {survivalFormatted}
            </div>
          </div>
        </div>

        {/* Placement Progress Line */}
        <div className="mt-4 flex items-center justify-between text-xs text-slate-400">
          <span className="inline-flex items-center gap-1.5">
            <Shield className="h-3.5 w-3.5 text-slate-500" />
            Placement #{summary.placement} of {summary.totalPlayers}
          </span>
          <span className="font-mono-num text-slate-300">
            Career Kills: {profile.totalKills}
          </span>
        </div>

        {/* Action Buttons */}
        <div className="mt-6 flex flex-col gap-2.5 sm:flex-row">
          <button
            type="button"
            onClick={onPlayAgain}
            className="flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-amber-500 px-5 py-3 font-display text-xl font-extrabold tracking-wider text-slate-950 transition-colors hover:bg-amber-400 active:scale-[0.99] whitespace-nowrap"
          >
            <RotateCcw className="h-5 w-5" />
            <span>PLAY AGAIN</span>
          </button>

          <button
            type="button"
            onClick={onReturnLobby}
            className="min-h-[48px] rounded-xl border border-slate-700 bg-slate-800/80 px-5 py-3 text-sm font-semibold text-slate-200 transition-colors hover:border-slate-500 hover:text-white whitespace-nowrap"
          >
            Lobby &amp; Loadout
          </button>
        </div>
      </div>
    </div>
  );
}
