import {
  CharacterConfig,
  CharacterId,
  GameSettings,
  PlayerProfile,
  PrimaryWeaponId,
  WeaponConfig,
  WeaponId,
} from './types';

export const WORLD_SIZE = 2500;
export const TOTAL_COMBATANTS = 18; // 1 player + 17 smart AI bots

export const LOBBY_BACKDROP_URL =
  '/src/assets/images/lobby_island_backdrop_1796363993378.jpg';

export const CHARACTERS: Record<CharacterId, CharacterConfig> = {
  kestrel: {
    id: 'kestrel',
    name: 'Kestrel',
    role: 'Flanker',
    skillName: 'Speed Dash',
    skillDescription:
      'Trigger a 3.2s velocity surge (+55% move speed, faster reload, evasive impulse).',
    cooldown: 10,
    accentColor: '#f59e0b',
    bodyColor: '#5c6b4d',
    helmetColor: '#3f4a35',
    portraitUrl: '/src/assets/images/char_striker_portrait_1796363996630.jpg',
    baseSpeed: 222,
    maxHp: 100,
  },
  vesper: {
    id: 'vesper',
    name: 'Vesper',
    role: 'Recon',
    skillName: 'Recon Scan',
    skillDescription:
      'Emit a 720m tactical pulse marking enemies through walls and on radar for 6s.',
    cooldown: 14,
    accentColor: '#38bdf8',
    bodyColor: '#3b4f63',
    helmetColor: '#1f2d3b',
    portraitUrl: '/src/assets/images/char_vanguard_portrait_1796363997250.jpg',
    baseSpeed: 212,
    maxHp: 100,
  },
  sora: {
    id: 'sora',
    name: 'Sora',
    role: 'Field Medic',
    skillName: 'Quick Heal',
    skillDescription:
      'Instant +40 HP nanite burst plus +24 HP regeneration over 3 seconds while moving.',
    cooldown: 15,
    accentColor: '#10b981',
    bodyColor: '#38574a',
    helmetColor: '#233830',
    portraitUrl: '/src/assets/images/char_medic_portrait_1796363996796.jpg',
    baseSpeed: 210,
    maxHp: 105,
  },
};

export const CHARACTER_LIST: CharacterConfig[] = [
  CHARACTERS.kestrel,
  CHARACTERS.vesper,
  CHARACTERS.sora,
];

export const WEAPONS: Record<WeaponId, WeaponConfig> = {
  ar: {
    id: 'ar',
    name: 'Valkyrie-7',
    category: 'Assault Rifle',
    damage: 25,
    headshotMult: 1.9,
    fireRate: 7.5,
    magSize: 30,
    reloadTime: 1.75,
    bulletSpeed: 1220,
    range: 700,
    spread: 0.042,
    recoilKick: 0.015,
    pellets: 1,
    moveSpeedMult: 0.96,
    color: '#fbbf24',
    barrelLength: 26,
    statDamage: 72,
    statRate: 74,
    statRange: 78,
    statMobility: 76,
    description: 'Balanced mid-range rifle with steady drag-headshot control.',
  },
  smg: {
    id: 'smg',
    name: 'Wasp-9',
    category: 'SMG',
    damage: 17,
    headshotMult: 1.85,
    fireRate: 12.2,
    magSize: 36,
    reloadTime: 1.4,
    bulletSpeed: 1060,
    range: 480,
    spread: 0.068,
    recoilKick: 0.011,
    pellets: 1,
    moveSpeedMult: 1.05,
    color: '#fb923c',
    barrelLength: 20,
    statDamage: 54,
    statRate: 96,
    statRange: 50,
    statMobility: 94,
    description: 'High-tempo close-quarters shredder with rapid strafe mobility.',
  },
  shotgun: {
    id: 'shotgun',
    name: 'Breacher-12',
    category: 'Shotgun',
    damage: 16, // x6 pellets = 96 close up
    headshotMult: 1.7,
    fireRate: 1.35,
    magSize: 6,
    reloadTime: 2.0,
    bulletSpeed: 980,
    range: 310,
    spread: 0.16,
    recoilKick: 0.055,
    pellets: 6,
    moveSpeedMult: 0.98,
    color: '#f87171',
    barrelLength: 24,
    statDamage: 95,
    statRate: 34,
    statRange: 30,
    statMobility: 82,
    description: '6-pellet tactical scattergun built for compound breaches.',
  },
  sniper: {
    id: 'sniper',
    name: 'Longbow-X',
    category: 'Sniper Rifle',
    damage: 82,
    headshotMult: 2.1,
    fireRate: 0.9,
    magSize: 5,
    reloadTime: 2.25,
    bulletSpeed: 1760,
    range: 1050,
    spread: 0.008,
    recoilKick: 0.04,
    pellets: 1,
    moveSpeedMult: 0.9,
    color: '#38bdf8',
    barrelLength: 33,
    statDamage: 98,
    statRate: 24,
    statRange: 100,
    statMobility: 62,
    description: 'High-velocity precision rifle capable of one-shot criticals.',
  },
  melee: {
    id: 'melee',
    name: 'Ridge Blade',
    category: 'Melee',
    damage: 48,
    headshotMult: 1.4,
    fireRate: 2.4,
    magSize: 1,
    reloadTime: 0,
    bulletSpeed: 0,
    range: 64,
    spread: 0,
    recoilKick: 0,
    pellets: 1,
    moveSpeedMult: 1.16,
    color: '#e2e8f0',
    barrelLength: 18,
    statDamage: 65,
    statRate: 60,
    statRange: 14,
    statMobility: 100,
    description: 'Lightweight tactical blade for max sprint speed and shattering shields.',
  },
};

export const PRIMARY_WEAPONS: PrimaryWeaponId[] = ['ar', 'smg', 'shotgun', 'sniper'];

export const BOT_NAMES = [
  'Atlas',
  'Maverick',
  'Valkyr',
  'Cinder',
  'Rook',
  'Zephyr',
  'Bram',
  'Nyx',
  'Tango',
  'Juno',
  'Talon',
  'Sable',
  'Koda',
  'Orin',
  'Vega',
  'Rift',
  'Drift',
  'Cairn',
  'Echo',
  'Flint',
];

export const ZONE_PHASES = [
  { wait: 18, shrink: 18, targetRadius: 940, dps: 2.5 },
  { wait: 16, shrink: 16, targetRadius: 600, dps: 5 },
  { wait: 14, shrink: 15, targetRadius: 340, dps: 8.5 },
  { wait: 12, shrink: 14, targetRadius: 150, dps: 13 },
  { wait: 10, shrink: 16, targetRadius: 0, dps: 18 },
];

export interface RankTier {
  label: string;
  minPoints: number;
  color: string;
}

export const RANK_TIERS: RankTier[] = [
  { label: 'Bronze', minPoints: 0, color: '#cd7f32' },
  { label: 'Silver', minPoints: 250, color: '#94a3b8' },
  { label: 'Gold', minPoints: 600, color: '#f59e0b' },
  { label: 'Platinum', minPoints: 1100, color: '#38bdf8' },
  { label: 'Diamond', minPoints: 1750, color: '#818cf8' },
  { label: 'Heroic', minPoints: 2600, color: '#ef4444' },
  { label: 'Grandmaster', minPoints: 3600, color: '#fbbf24' },
];

export function getRankForPoints(points: number): RankTier {
  let current = RANK_TIERS[0];
  for (const tier of RANK_TIERS) {
    if (points >= tier.minPoints) {
      current = tier;
    }
  }
  return current;
}

const SETTINGS_KEY = 'sunbreak_settings_v1';
const PROFILE_KEY = 'sunbreak_profile_v1';

export const DEFAULT_SETTINGS: GameSettings = {
  soundEnabled: true,
  graphicsQuality: 'high',
  sensitivity: 1.0,
  touchMode: 'auto',
};

export const DEFAULT_PROFILE: PlayerProfile = {
  rankPoints: 120,
  totalKills: 0,
  totalWins: 0,
  matchesPlayed: 0,
};

export function loadSettings(): GameSettings {
  try {
    const raw = localStorage.getItem(SETTINGS_KEY);
    if (!raw) return { ...DEFAULT_SETTINGS };
    const parsed = JSON.parse(raw);
    return {
      soundEnabled: typeof parsed.soundEnabled === 'boolean' ? parsed.soundEnabled : true,
      graphicsQuality: parsed.graphicsQuality === 'low' ? 'low' : 'high',
      sensitivity:
        typeof parsed.sensitivity === 'number'
          ? Math.max(0.4, Math.min(2.0, parsed.sensitivity))
          : 1.0,
      touchMode:
        parsed.touchMode === 'on' || parsed.touchMode === 'off' ? parsed.touchMode : 'auto',
    };
  } catch {
    return { ...DEFAULT_SETTINGS };
  }
}

export function saveSettings(settings: GameSettings): void {
  try {
    localStorage.setItem(SETTINGS_KEY, JSON.stringify(settings));
  } catch {
    // ignore storage errors
  }
}

export function loadProfile(): PlayerProfile {
  try {
    const raw = localStorage.getItem(PROFILE_KEY);
    if (!raw) return { ...DEFAULT_PROFILE };
    const parsed = JSON.parse(raw);
    return {
      rankPoints: Math.max(0, Number(parsed.rankPoints) || 0),
      totalKills: Math.max(0, Number(parsed.totalKills) || 0),
      totalWins: Math.max(0, Number(parsed.totalWins) || 0),
      matchesPlayed: Math.max(0, Number(parsed.matchesPlayed) || 0),
    };
  } catch {
    return { ...DEFAULT_PROFILE };
  }
}

export function saveProfile(profile: PlayerProfile): void {
  try {
    localStorage.setItem(PROFILE_KEY, JSON.stringify(profile));
  } catch {
    // ignore storage errors
  }
}
