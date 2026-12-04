export type ScreenMode = 'LOBBY' | 'PLAYING' | 'PAUSED' | 'SUMMARY';

export type CharacterId = 'kestrel' | 'vesper' | 'sora';
export type WeaponId = 'ar' | 'smg' | 'shotgun' | 'sniper' | 'melee';
export type PrimaryWeaponId = Exclude<WeaponId, 'melee'>;
export type GraphicsQuality = 'high' | 'low';
export type TouchControlMode = 'auto' | 'on' | 'off';

export interface GameSettings {
  soundEnabled: boolean;
  graphicsQuality: GraphicsQuality;
  sensitivity: number; // 0.4 to 2.0
  touchMode: TouchControlMode;
}

export interface PlayerProfile {
  rankPoints: number;
  totalKills: number;
  totalWins: number;
  matchesPlayed: number;
}

export interface CharacterConfig {
  id: CharacterId;
  name: string;
  role: string;
  skillName: string;
  skillDescription: string;
  cooldown: number; // seconds
  accentColor: string;
  bodyColor: string;
  helmetColor: string;
  portraitUrl: string;
  baseSpeed: number;
  maxHp: number;
}

export interface WeaponConfig {
  id: WeaponId;
  name: string;
  category: string;
  damage: number;
  headshotMult: number;
  fireRate: number; // shots per second
  magSize: number;
  reloadTime: number; // seconds
  bulletSpeed: number;
  range: number;
  spread: number; // radians base spread
  recoilKick: number;
  pellets: number;
  moveSpeedMult: number;
  color: string;
  barrelLength: number;
  statDamage: number; // 0-100 display
  statRate: number;
  statRange: number;
  statMobility: number;
  description: string;
}

export interface WeaponSlotState {
  weaponId: WeaponId;
  ammoInMag: number;
  reserveAmmo: number;
}

export type LootType = 'weapon' | 'armor' | 'helmet' | 'medkit' | 'ammo' | 'shield';

export interface LootItem {
  id: number;
  x: number;
  y: number;
  type: LootType;
  weaponId?: PrimaryWeaponId;
  tier?: 1 | 2 | 3; // For armor / helmet
  amount?: number;
  bobOffset: number;
  picked: boolean;
}

export interface WallRect {
  x: number;
  y: number;
  w: number;
  h: number;
  kind: 'building_wall' | 'cover' | 'crate' | 'rock';
  color: string;
  height: number; // 2.5D visual extrusion
}

export interface Building {
  id: number;
  x: number;
  y: number;
  w: number;
  h: number;
  roofColor: string;
  floorColor: string;
  name?: string;
  walls: WallRect[];
  roofAlpha: number;
}

export interface TreeObj {
  x: number;
  y: number;
  trunkRadius: number;
  canopyRadius: number;
  kind: 'pine' | 'palm';
  hueShift: number;
}

export interface MapPOI {
  name: string;
  x: number;
  y: number;
}

export interface EnergyShieldSegment {
  x1: number;
  y1: number;
  x2: number;
  y2: number;
}

export interface EnergyShield {
  id: number;
  ownerId: number;
  cx: number;
  cy: number;
  angle: number;
  hp: number;
  maxHp: number;
  life: number;
  maxLife: number;
  deployAnim: number; // 0 -> 1
  segments: EnergyShieldSegment[];
  hitFlash: number;
}

export interface Combatant {
  id: number;
  name: string;
  isPlayer: boolean;
  characterId: CharacterId;
  x: number;
  y: number;
  vx: number;
  vy: number;
  radius: number;
  angle: number;
  prevAngle: number;
  angularVelocity: number;
  hp: number;
  maxHp: number;
  armor: number; // 0..100
  armorTier: 0 | 1 | 2 | 3;
  helmetTier: 0 | 1 | 2 | 3;
  alive: boolean;
  kills: number;
  damageDealt: number;
  headshots: number;

  // Inventory
  slots: [WeaponSlotState, WeaponSlotState | null, WeaponSlotState]; // Primary 1, Primary 2, Melee
  activeSlot: 0 | 1 | 2;
  medkits: number;
  shieldCharges: number;

  // Action timers
  fireCooldown: number;
  reloadTimer: number;
  reloadDuration: number;
  healTimer: number;
  healDuration: number;
  meleeSwingTimer: number;
  skillCooldown: number;
  skillActiveTimer: number;
  dashTimer: number;
  regenTimer: number;
  hitFlash: number;
  muzzleFlash: number;
  recoilBloom: number;
  sprinting: boolean;
  stepAccum: number;

  // Parachute state
  inPlane: boolean;
  parachuting: boolean;
  altitude: number; // 0 = ground, 1 = high sky

  // Bot AI fields
  aiState: 'loot' | 'roam' | 'engage' | 'cover' | 'heal';
  aiTargetX: number;
  aiTargetY: number;
  aiDecisionTimer: number;
  aiEnemyId: number | null;
  aiStrafeDir: number;
  aiBurstTimer: number;
  aiPauseTimer: number;
  aiSkillBias: number; // 0.6..1.15
  aiDropDelay: number;
  revealedTimer: number; // From Recon Scan
}

export interface Bullet {
  id: number;
  ownerId: number;
  weaponId: WeaponId;
  x: number;
  y: number;
  prevX: number;
  prevY: number;
  vx: number;
  vy: number;
  damage: number;
  headshotMult: number;
  rangeLeft: number;
  color: string;
  dragBonus: boolean; // Earned from precision/drag aim flick
  alive: boolean;
}

export interface Particle {
  x: number;
  y: number;
  vx: number;
  vy: number;
  size: number;
  color: string;
  alpha: number;
  life: number;
  maxLife: number;
  drag: number;
  shape: 'circle' | 'spark' | 'ring' | 'shell';
  angle?: number;
  spin?: number;
}

export interface FloatingNumber {
  x: number;
  y: number;
  vy: number;
  text: string;
  color: string;
  scale: number;
  isCrit: boolean;
  life: number;
  maxLife: number;
}

export interface KillFeedItem {
  id: number;
  killer: string;
  victim: string;
  weapon: string;
  isHeadshot: boolean;
  isPlayerInvolved: boolean;
  timestamp: number;
}

export interface ZoneState {
  phase: number;
  currentX: number;
  currentY: number;
  currentRadius: number;
  nextX: number;
  nextY: number;
  nextRadius: number;
  shrinking: boolean;
  timer: number; // seconds until next state change
  dps: number;
}

export interface MatchSummary {
  victory: boolean;
  placement: number;
  totalPlayers: number;
  kills: number;
  headshots: number;
  damageDealt: number;
  survivalTime: number; // seconds
  rankPointsDelta: number;
  characterId: CharacterId;
  killedBy: string | null;
}

export interface NearbyLootPrompt {
  id: number;
  weaponId: PrimaryWeaponId;
  name: string;
  category: string;
}

export interface HudSnapshot {
  phase: 'plane' | 'parachute' | 'combat' | 'ended';
  aliveCount: number;
  totalPlayers: number;
  kills: number;
  hp: number;
  maxHp: number;
  armor: number;
  armorTier: number;
  helmetTier: number;
  slots: [WeaponSlotState, WeaponSlotState | null, WeaponSlotState];
  activeSlot: 0 | 1 | 2;
  medkits: number;
  shieldCharges: number;
  reloading: boolean;
  reloadProgress: number;
  healing: boolean;
  healProgress: number;
  skillCooldown: number;
  skillMaxCooldown: number;
  skillActive: boolean;
  sprinting: boolean;
  outsideZone: boolean;
  zonePhase: number;
  zoneShrinking: boolean;
  zoneTimer: number;
  altitude: number;
  nearbyWeapon: NearbyLootPrompt | null;
  killFeed: KillFeedItem[];
  characterId: CharacterId;
  hitmarkerType: 'none' | 'body' | 'crit' | 'kill';
  joystickActive: boolean;
  joystickOriginX: number;
  joystickOriginY: number;
  joystickKnobX: number;
  joystickKnobY: number;
  reconEnemiesDetected: number;
  bannerMessage: string | null;
}
