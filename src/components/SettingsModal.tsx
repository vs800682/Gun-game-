import { Volume2, VolumeX, X } from 'lucide-react';
import { GameSettings, GraphicsQuality, TouchControlMode } from '../game/types';

interface SettingsModalProps {
  settings: GameSettings;
  onChange: (next: GameSettings) => void;
  onClose: () => void;
}

export function SettingsModal({ settings, onChange, onClose }: SettingsModalProps) {
  const setQuality = (graphicsQuality: GraphicsQuality) =>
    onChange({ ...settings, graphicsQuality });

  const setTouchMode = (touchMode: TouchControlMode) =>
    onChange({ ...settings, touchMode });

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4"
      role="dialog"
      aria-modal="true"
      aria-label="Game Settings"
    >
      <div className="w-full max-w-md rounded-xl border border-slate-700/80 bg-[#121921] p-6 shadow-2xl">
        <div className="flex items-center justify-between border-b border-slate-800 pb-4">
          <h2 className="font-display text-2xl font-bold tracking-wide text-slate-100">
            Settings
          </h2>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close settings"
            className="flex h-10 w-10 items-center justify-center rounded-lg text-slate-400 transition-colors hover:bg-slate-800 hover:text-white focus-visible:outline-2 focus-visible:outline-amber-400"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="mt-5 space-y-6">
          {/* Sound Toggle */}
          <div className="flex items-center justify-between gap-4">
            <div>
              <div className="text-sm font-semibold text-slate-100">Sound Effects</div>
              <div className="text-xs text-slate-400">
                Gunshots, headshot dings, shield &amp; skill audio
              </div>
            </div>
            <button
              type="button"
              onClick={() => onChange({ ...settings, soundEnabled: !settings.soundEnabled })}
              className={`flex min-h-[44px] items-center gap-2 rounded-lg border px-4 py-2 text-sm font-semibold transition-colors whitespace-nowrap shrink-0 ${
                settings.soundEnabled
                  ? 'border-amber-500/60 bg-amber-500/15 text-amber-300'
                  : 'border-slate-700 bg-slate-800/70 text-slate-400'
              }`}
            >
              {settings.soundEnabled ? (
                <>
                  <Volume2 className="h-4 w-4" />
                  <span>On</span>
                </>
              ) : (
                <>
                  <VolumeX className="h-4 w-4" />
                  <span>Muted</span>
                </>
              )}
            </button>
          </div>

          {/* Graphics Quality */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-100">Graphics Quality</span>
              <span className="text-xs text-slate-400">
                {settings.graphicsQuality === 'high'
                  ? 'Shadows, shell casings & full resolution'
                  : 'Performance mode for older phones'}
              </span>
            </div>
            <div className="grid grid-cols-2 gap-2 rounded-lg bg-[#0b1016] p-1">
              {(['low', 'high'] as GraphicsQuality[]).map((mode) => (
                <button
                  key={mode}
                  type="button"
                  onClick={() => setQuality(mode)}
                  className={`min-h-[42px] rounded-md px-4 py-2 text-sm font-semibold capitalize transition-colors whitespace-nowrap ${
                    settings.graphicsQuality === mode
                      ? 'bg-amber-500 text-slate-950'
                      : 'text-slate-300 hover:bg-slate-800/80 hover:text-white'
                  }`}
                >
                  {mode}
                </button>
              ))}
            </div>
          </div>

          {/* Sensitivity Slider */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <label htmlFor="aim-sensitivity" className="text-sm font-semibold text-slate-100">
                Aim Sensitivity
              </label>
              <span className="font-mono-num text-sm font-semibold text-amber-400">
                {Math.round(settings.sensitivity * 100)}%
              </span>
            </div>
            <input
              id="aim-sensitivity"
              type="range"
              min={0.4}
              max={2.0}
              step={0.05}
              value={settings.sensitivity}
              onChange={(e) =>
                onChange({ ...settings, sensitivity: parseFloat(e.target.value) })
              }
              className="tactical-range w-full"
            />
            <div className="mt-1.5 flex justify-between text-xs text-slate-500">
              <span>Precision</span>
              <span>Balanced</span>
              <span>Fast Flick</span>
            </div>
          </div>

          {/* Touch Controls Visibility */}
          <div>
            <div className="mb-2 flex items-center justify-between">
              <span className="text-sm font-semibold text-slate-100">On-Screen Touch HUD</span>
              <span className="text-xs text-slate-400">Auto-detects phones &amp; tablets</span>
            </div>
            <div className="grid grid-cols-3 gap-1.5 rounded-lg bg-[#0b1016] p-1">
              {(
                [
                  { id: 'auto', label: 'Auto' },
                  { id: 'on', label: 'Always On' },
                  { id: 'off', label: 'Hidden' },
                ] as Array<{ id: TouchControlMode; label: string }>
              ).map((opt) => (
                <button
                  key={opt.id}
                  type="button"
                  onClick={() => setTouchMode(opt.id)}
                  className={`min-h-[40px] rounded-md px-2 py-1.5 text-xs font-semibold transition-colors whitespace-nowrap ${
                    settings.touchMode === opt.id
                      ? 'bg-slate-200 text-slate-950'
                      : 'text-slate-400 hover:bg-slate-800 hover:text-white'
                  }`}
                >
                  {opt.label}
                </button>
              ))}
            </div>
          </div>
        </div>

        <div className="mt-6 flex justify-end border-t border-slate-800 pt-4">
          <button
            type="button"
            onClick={onClose}
            className="min-h-[44px] rounded-lg bg-amber-500 px-6 py-2.5 text-sm font-bold text-slate-950 transition-transform hover:bg-amber-400 active:scale-[0.98] whitespace-nowrap"
          >
            Done
          </button>
        </div>
      </div>
    </div>
  );
}
