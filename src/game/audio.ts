import { WeaponId } from './types';

class SoundEngine {
  private ctx: AudioContext | null = null;
  private noiseBuffer: AudioBuffer | null = null;
  private enabled = true;
  private lastShotTime = 0;

  setEnabled(enabled: boolean): void {
    this.enabled = enabled;
  }

  isEnabled(): boolean {
    return this.enabled;
  }

  unlock(): void {
    if (!this.enabled) return;
    if (!this.ctx) {
      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext;
      if (!AudioCtx) return;
      this.ctx = new AudioCtx();
      this.createNoiseBuffer();
    }
    if (this.ctx.state === 'suspended') {
      this.ctx.resume().catch(() => {});
    }
  }

  private createNoiseBuffer(): void {
    if (!this.ctx) return;
    const sampleRate = this.ctx.sampleRate;
    const length = Math.floor(sampleRate * 0.5);
    const buffer = this.ctx.createBuffer(1, length, sampleRate);
    const data = buffer.getChannelData(0);
    for (let i = 0; i < length; i++) {
      data[i] = Math.random() * 2 - 1;
    }
    this.noiseBuffer = buffer;
  }

  private ensureReady(): AudioContext | null {
    if (!this.enabled) return null;
    if (!this.ctx) {
      this.unlock();
    }
    if (!this.ctx || this.ctx.state !== 'running') return null;
    return this.ctx;
  }

  playShot(weaponId: WeaponId, volumeScale = 1): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.noiseBuffer) return;

    const now = ctx.currentTime;
    if (volumeScale < 0.5 && now - this.lastShotTime < 0.04) return;
    this.lastShotTime = now;

    const vol = Math.min(1, Math.max(0.05, volumeScale));

    if (weaponId === 'melee') {
      this.playNoiseBurst(ctx, now, 0.11, 900, 320, 0.22 * vol, 'bandpass');
      return;
    }

    if (weaponId === 'ar') {
      this.playNoiseBurst(ctx, now, 0.09, 1450, 260, 0.32 * vol, 'bandpass');
      this.playTone(ctx, now, 175, 58, 0.08, 'sawtooth', 0.24 * vol);
    } else if (weaponId === 'smg') {
      this.playNoiseBurst(ctx, now, 0.06, 2200, 520, 0.22 * vol, 'highpass');
      this.playTone(ctx, now, 260, 95, 0.05, 'triangle', 0.18 * vol);
    } else if (weaponId === 'shotgun') {
      this.playNoiseBurst(ctx, now, 0.22, 850, 120, 0.48 * vol, 'lowpass');
      this.playTone(ctx, now, 130, 36, 0.18, 'sawtooth', 0.36 * vol);
    } else if (weaponId === 'sniper') {
      this.playNoiseBurst(ctx, now, 0.24, 2400, 180, 0.45 * vol, 'bandpass');
      this.playTone(ctx, now, 320, 44, 0.2, 'sawtooth', 0.34 * vol);
      this.playTone(ctx, now + 0.02, 1100, 380, 0.14, 'sine', 0.14 * vol);
    }
  }

  playHit(isHeadshot: boolean): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;

    if (isHeadshot) {
      // Crisp golden metallic headshot ding!
      this.playTone(ctx, now, 1380, 1840, 0.08, 'triangle', 0.28);
      this.playTone(ctx, now + 0.03, 2120, 2650, 0.16, 'sine', 0.24);
    } else {
      // Tactical body thud
      this.playTone(ctx, now, 260, 120, 0.06, 'triangle', 0.18);
    }
  }

  playShieldDeploy(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, 180, 620, 0.16, 'sine', 0.28);
    this.playTone(ctx, now + 0.04, 420, 980, 0.18, 'triangle', 0.18);
    this.playNoiseBurst(ctx, now, 0.12, 1800, 600, 0.18, 'bandpass');
  }

  playShieldHit(shattered: boolean): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    if (shattered) {
      this.playNoiseBurst(ctx, now, 0.24, 2600, 380, 0.3, 'highpass');
      this.playTone(ctx, now, 540, 130, 0.2, 'sawtooth', 0.2);
    } else {
      this.playTone(ctx, now, 720, 460, 0.05, 'sine', 0.12);
    }
  }

  playHealComplete(): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, 440, 554, 0.14, 'sine', 0.18);
    this.playTone(ctx, now + 0.09, 554, 659, 0.16, 'sine', 0.2);
    this.playTone(ctx, now + 0.18, 659, 880, 0.24, 'triangle', 0.22);
  }

  playSkill(kind: 'dash' | 'recon' | 'heal'): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;

    if (kind === 'dash') {
      this.playNoiseBurst(ctx, now, 0.22, 1600, 400, 0.26, 'bandpass');
      this.playTone(ctx, now, 280, 660, 0.18, 'sine', 0.2);
    } else if (kind === 'recon') {
      this.playTone(ctx, now, 880, 1320, 0.14, 'sine', 0.22);
      this.playTone(ctx, now + 0.14, 1320, 990, 0.28, 'sine', 0.18);
    } else {
      this.playHealComplete();
    }
  }

  playReload(): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, 420, 260, 0.05, 'square', 0.1);
    this.playTone(ctx, now + 0.08, 620, 820, 0.05, 'triangle', 0.12);
  }

  playPickup(): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, 520, 760, 0.07, 'sine', 0.14);
  }

  playElimination(): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, 330, 165, 0.14, 'sawtooth', 0.2);
    this.playTone(ctx, now + 0.05, 587, 880, 0.22, 'triangle', 0.22);
  }

  playVictory(): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;
    const notes = [523.25, 659.25, 783.99, 1046.5];
    notes.forEach((freq, idx) => {
      this.playTone(ctx, now + idx * 0.11, freq, freq * 1.01, 0.36, 'triangle', 0.22);
    });
  }

  playDefeat(): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, 320, 220, 0.24, 'sawtooth', 0.18);
    this.playTone(ctx, now + 0.22, 220, 140, 0.36, 'triangle', 0.2);
  }

  playDropJump(): void {
    const ctx = this.ensureReady();
    if (!ctx || !this.noiseBuffer) return;
    const now = ctx.currentTime;
    this.playNoiseBurst(ctx, now, 0.35, 900, 260, 0.22, 'lowpass');
    this.playTone(ctx, now, 440, 220, 0.28, 'sine', 0.16);
  }

  playUiClick(): void {
    const ctx = this.ensureReady();
    if (!ctx) return;
    const now = ctx.currentTime;
    this.playTone(ctx, now, 680, 520, 0.04, 'triangle', 0.1);
  }

  private playTone(
    ctx: AudioContext,
    startTime: number,
    startFreq: number,
    endFreq: number,
    duration: number,
    type: OscillatorType,
    volume: number
  ): void {
    const osc = ctx.createOscillator();
    const gain = ctx.createGain();
    osc.type = type;
    osc.frequency.setValueAtTime(startFreq, startTime);
    osc.frequency.exponentialRampToValueAtTime(Math.max(20, endFreq), startTime + duration);

    gain.gain.setValueAtTime(0.0001, startTime);
    gain.gain.linearRampToValueAtTime(volume, startTime + 0.008);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    osc.connect(gain);
    gain.connect(ctx.destination);
    osc.start(startTime);
    osc.stop(startTime + duration + 0.02);
  }

  private playNoiseBurst(
    ctx: AudioContext,
    startTime: number,
    duration: number,
    startFreq: number,
    endFreq: number,
    volume: number,
    filterType: BiquadFilterType
  ): void {
    if (!this.noiseBuffer) return;
    const src = ctx.createBufferSource();
    src.buffer = this.noiseBuffer;

    const filter = ctx.createBiquadFilter();
    filter.type = filterType;
    filter.frequency.setValueAtTime(startFreq, startTime);
    filter.frequency.exponentialRampToValueAtTime(Math.max(40, endFreq), startTime + duration);

    const gain = ctx.createGain();
    gain.gain.setValueAtTime(volume, startTime);
    gain.gain.exponentialRampToValueAtTime(0.0001, startTime + duration);

    src.connect(filter);
    filter.connect(gain);
    gain.connect(ctx.destination);
    src.start(startTime);
    src.stop(startTime + duration + 0.02);
  }
}

export const soundEngine = new SoundEngine();
