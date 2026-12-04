import { soundEngine } from './audio';
import {
  BOT_NAMES,
  CHARACTERS,
  PRIMARY_WEAPONS,
  TOTAL_COMBATANTS,
  WEAPONS,
  WORLD_SIZE,
  ZONE_PHASES,
} from './config';
import { ArenaMap, generateArenaMap } from './mapGen';
import {
  Bullet,
  CharacterId,
  Combatant,
  EnergyShield,
  EnergyShieldSegment,
  FloatingNumber,
  GameSettings,
  HudSnapshot,
  KillFeedItem,
  LootItem,
  MatchSummary,
  NearbyLootPrompt,
  Particle,
  PrimaryWeaponId,
  WallRect,
  WeaponId,
  ZoneState,
} from './types';

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

function normalizeAngle(a: number): number {
  while (a > Math.PI) a -= Math.PI * 2;
  while (a < -Math.PI) a += Math.PI * 2;
  return a;
}

function lerpAngle(a: number, b: number, t: number): number {
  const diff = normalizeAngle(b - a);
  return a + diff * t;
}

function distToSegment(
  px: number,
  py: number,
  x1: number,
  y1: number,
  x2: number,
  y2: number
): { dist: number; cx: number; cy: number } {
  const dx = x2 - x1;
  const dy = y2 - y1;
  const lenSq = dx * dx + dy * dy;
  let t = 0;
  if (lenSq > 0.0001) {
    t = clamp(((px - x1) * dx + (py - y1) * dy) / lenSq, 0, 1);
  }
  const cx = x1 + t * dx;
  const cy = y1 + t * dy;
  return { dist: Math.hypot(px - cx, py - cy), cx, cy };
}

function segmentIntersectsRect(
  x1: number,
  y1: number,
  x2: number,
  y2: number,
  r: WallRect
): boolean {
  let t0 = 0;
  let t1 = 1;
  const dx = x2 - x1;
  const dy = y2 - y1;
  const checks = [
    [-dx, x1 - r.x],
    [dx, r.x + r.w - x1],
    [-dy, y1 - r.y],
    [dy, r.y + r.h - y1],
  ];
  for (const [p, q] of checks) {
    if (Math.abs(p) < 1e-6) {
      if (q < 0) return false;
    } else {
      const t = q / p;
      if (p < 0) {
        if (t > t1) return false;
        if (t > t0) t0 = t;
      } else {
        if (t < t0) return false;
        if (t < t1) t1 = t;
      }
    }
  }
  return t0 <= t1;
}

function segmentsIntersect(
  ax: number,
  ay: number,
  bx: number,
  by: number,
  cx: number,
  cy: number,
  dx: number,
  dy: number
): { hit: boolean; x: number; y: number } {
  const rX = bx - ax;
  const rY = by - ay;
  const sX = dx - cx;
  const sY = dy - cy;
  const denom = rX * sY - rY * sX;
  if (Math.abs(denom) < 1e-6) return { hit: false, x: 0, y: 0 };
  const t = ((cx - ax) * sY - (cy - ay) * sX) / denom;
  const u = ((cx - ax) * rY - (cy - ay) * rX) / denom;
  if (t >= 0 && t <= 1 && u >= 0 && u <= 1) {
    return { hit: true, x: ax + t * rX, y: ay + t * rY };
  }
  return { hit: false, x: 0, y: 0 };
}

interface ReconWave {
  x: number;
  y: number;
  radius: number;
  maxRadius: number;
  alpha: number;
}

interface GunPing {
  x: number;
  y: number;
  life: number;
}

export interface EngineCallbacks {
  onHudUpdate: (hud: HudSnapshot) => void;
  onMatchEnd: (summary: MatchSummary) => void;
  onPauseRequest: () => void;
}

export class BattleRoyaleEngine {
  private canvas: HTMLCanvasElement;
  private ctx: CanvasRenderingContext2D;
  private callbacks: EngineCallbacks;
  private settings: GameSettings;
  private map: ArenaMap;

  private combatants: Combatant[] = [];
  private player!: Combatant;
  private bullets: Bullet[] = [];
  private shields: EnergyShield[] = [];
  private particles: Particle[] = [];
  private floatingNumbers: FloatingNumber[] = [];
  private killFeed: KillFeedItem[] = [];
  private reconWaves: ReconWave[] = [];
  private gunPings: GunPing[] = [];

  private nextId = 1;
  private matchTime = 0;
  private running = false;
  private paused = false;
  private ended = false;
  private rafId = 0;
  private lastTimestamp = 0;
  private hudEmitAccum = 0;
  private hitstopTimer = 0;

  // Plane drop state
  private planeX = 0;
  private planeY = 0;
  private planeAngle = 0;
  private planeStartX = 0;
  private planeStartY = 0;
  private planeEndX = 0;
  private planeEndY = 0;
  private planeProgress = 0;
  private dropTargetX = WORLD_SIZE / 2;
  private dropTargetY = WORLD_SIZE / 2;
  private hasDropTarget = false;

  // Camera
  private camX = WORLD_SIZE / 2;
  private camY = WORLD_SIZE / 2;
  private camZoom = 0.58;
  private shakeMag = 0;

  // Safe Zone
  private zone!: ZoneState;
  private zoneStartX = WORLD_SIZE / 2;
  private zoneStartY = WORLD_SIZE / 2;
  private zoneStartRadius = 1520;
  private zoneTickAccum = 0;

  // Visual feedback
  private hitmarkerType: 'none' | 'body' | 'crit' | 'kill' = 'none';
  private hitmarkerTimer = 0;
  private playerDamageVignette = 0;
  private bannerMessage: string | null = null;
  private bannerTimer = 0;
  private killedByName: string | null = null;
  private reconCount = 0;

  // Desktop input state
  private keys = new Set<string>();
  private mouseScreenX = 0;
  private mouseScreenY = 0;
  private mouseDown = false;
  private usingMouse = false;

  // Mobile multi-touch state
  private touchMoveId: number | null = null;
  private touchAimId: number | null = null;
  private joyOriginX = 0;
  private joyOriginY = 0;
  private joyKnobX = 0;
  private joyKnobY = 0;
  private joyVecX = 0;
  private joyVecY = 0;
  private aimLastX = 0;
  private aimLastY = 0;
  private touchFiring = false;
  private sprintToggled = false;
  private dragAimImpulse = 0;

  // Resize tracking
  private viewW = 1280;
  private viewH = 720;

  constructor(
    canvas: HTMLCanvasElement,
    characterId: CharacterId,
    startingWeapon: PrimaryWeaponId,
    settings: GameSettings,
    callbacks: EngineCallbacks
  ) {
    this.canvas = canvas;
    const context = canvas.getContext('2d', { alpha: false });
    if (!context) {
      throw new Error('Could not initialize 2D canvas context');
    }
    this.ctx = context;
    this.settings = { ...settings };
    this.callbacks = callbacks;
    this.map = generateArenaMap(Math.floor(Math.random() * 1000000));

    this.initMatch(characterId, startingWeapon);
    this.handleResize();
    this.bindEvents();
  }

  private initMatch(characterId: CharacterId, startingWeapon: PrimaryWeaponId): void {
    this.matchTime = 0;
    this.ended = false;
    this.killedByName = null;
    this.bullets = [];
    this.shields = [];
    this.particles = [];
    this.floatingNumbers = [];
    this.killFeed = [];
    this.reconWaves = [];
    this.gunPings = [];

    // Random flight path across island
    const edgeAngle = Math.random() * Math.PI * 2;
    const dist = WORLD_SIZE * 0.62;
    const cx = WORLD_SIZE / 2;
    const cy = WORLD_SIZE / 2;
    this.planeStartX = cx - Math.cos(edgeAngle) * dist;
    this.planeStartY = cy - Math.sin(edgeAngle) * dist;
    this.planeEndX = cx + Math.cos(edgeAngle) * dist;
    this.planeEndY = cy + Math.sin(edgeAngle) * dist;
    this.planeX = this.planeStartX;
    this.planeY = this.planeStartY;
    this.planeAngle = edgeAngle;
    this.planeProgress = 0;

    // Initialize Safe Zone
    const firstNextX = cx + (Math.random() - 0.5) * 320;
    const firstNextY = cy + (Math.random() - 0.5) * 320;
    this.zoneStartX = cx;
    this.zoneStartY = cy;
    this.zoneStartRadius = 1540;
    this.zone = {
      phase: 0,
      currentX: cx,
      currentY: cy,
      currentRadius: 1540,
      nextX: firstNextX,
      nextY: firstNextY,
      nextRadius: ZONE_PHASES[0].targetRadius,
      shrinking: false,
      timer: ZONE_PHASES[0].wait,
      dps: ZONE_PHASES[0].dps,
    };

    // Create player
    this.player = this.createCombatant(
      'You',
      true,
      characterId,
      startingWeapon,
      this.planeX,
      this.planeY
    );
    this.combatants = [this.player];

    // Create 17 smart AI enemy combatants
    const charIds: CharacterId[] = ['kestrel', 'vesper', 'sora'];
    const shuffledNames = [...BOT_NAMES].sort(() => Math.random() - 0.5);

    for (let i = 0; i < TOTAL_COMBATANTS - 1; i++) {
      const botChar = charIds[i % charIds.length];
      const botWeapon =
        PRIMARY_WEAPONS[Math.floor(Math.random() * PRIMARY_WEAPONS.length)] as PrimaryWeaponId;
      const bot = this.createCombatant(
        shuffledNames[i % shuffledNames.length],
        false,
        botChar,
        botWeapon,
        this.planeX,
        this.planeY
      );
      bot.aiDropDelay = 0.3 + Math.random() * 4.4;
      bot.aiSkillBias = 0.65 + Math.random() * 0.45;
      // Pick distinct POI or mid-island landing spot
      const poi = this.map.pois[i % this.map.pois.length];
      bot.aiTargetX = clamp(poi.x + (Math.random() - 0.5) * 360, 260, WORLD_SIZE - 260);
      bot.aiTargetY = clamp(poi.y + (Math.random() - 0.5) * 360, 260, WORLD_SIZE - 260);
      this.combatants.push(bot);
    }

    this.camX = this.planeX;
    this.camY = this.planeY;
    this.camZoom = 0.54;
    this.showBanner('TAP MAP OR PRESS SPACE TO DROP', 3.5);
  }

  private createCombatant(
    name: string,
    isPlayer: boolean,
    characterId: CharacterId,
    primaryWeapon: PrimaryWeaponId,
    x: number,
    y: number
  ): Combatant {
    const charCfg = CHARACTERS[characterId];
    const wCfg = WEAPONS[primaryWeapon];
    return {
      id: this.nextId++,
      name,
      isPlayer,
      characterId,
      x,
      y,
      vx: 0,
      vy: 0,
      radius: 17,
      angle: 0,
      prevAngle: 0,
      angularVelocity: 0,
      hp: charCfg.maxHp,
      maxHp: charCfg.maxHp,
      armor: isPlayer ? 25 : 20,
      armorTier: isPlayer ? 1 : 1,
      helmetTier: 0,
      alive: true,
      kills: 0,
      damageDealt: 0,
      headshots: 0,
      slots: [
        {
          weaponId: primaryWeapon,
          ammoInMag: wCfg.magSize,
          reserveAmmo: wCfg.magSize * 3,
        },
        null,
        {
          weaponId: 'melee',
          ammoInMag: 1,
          reserveAmmo: 0,
        },
      ],
      activeSlot: 0,
      medkits: isPlayer ? 2 : 1,
      shieldCharges: isPlayer ? 2 : 1,
      fireCooldown: 0,
      reloadTimer: 0,
      reloadDuration: 0,
      healTimer: 0,
      healDuration: 0,
      meleeSwingTimer: 0,
      skillCooldown: 0,
      skillActiveTimer: 0,
      dashTimer: 0,
      regenTimer: 0,
      hitFlash: 0,
      muzzleFlash: 0,
      recoilBloom: 0,
      sprinting: false,
      stepAccum: 0,
      inPlane: true,
      parachuting: false,
      altitude: 1,
      aiState: 'loot',
      aiTargetX: WORLD_SIZE / 2,
      aiTargetY: WORLD_SIZE / 2,
      aiDecisionTimer: 0.2,
      aiEnemyId: null,
      aiStrafeDir: Math.random() < 0.5 ? -1 : 1,
      aiBurstTimer: 0,
      aiPauseTimer: 0,
      aiSkillBias: 0.85,
      aiDropDelay: 1,
      revealedTimer: 0,
    };
  }

  public start(): void {
    if (this.running) return;
    this.running = true;
    this.lastTimestamp = performance.now();
    this.emitHud();
    this.rafId = requestAnimationFrame(this.loop);
  }

  public destroy(): void {
    this.running = false;
    cancelAnimationFrame(this.rafId);
    this.unbindEvents();
  }

  public setPaused(paused: boolean): void {
    this.paused = paused;
    if (paused) {
      this.keys.clear();
      this.mouseDown = false;
      this.touchFiring = false;
    } else {
      this.lastTimestamp = performance.now();
    }
  }

  public updateSettings(settings: GameSettings): void {
    const qualityChanged = this.settings.graphicsQuality !== settings.graphicsQuality;
    this.settings = { ...settings };
    soundEngine.setEnabled(settings.soundEnabled);
    if (qualityChanged) {
      this.handleResize();
    }
  }

  // --- Public HUD Action Triggers ---

  public dropFromPlane(): void {
    if (!this.player.inPlane || !this.player.alive) return;
    soundEngine.unlock();
    soundEngine.playDropJump();
    this.player.inPlane = false;
    this.player.parachuting = true;
    this.player.altitude = 1;
    this.player.x = clamp(this.planeX, 260, WORLD_SIZE - 260);
    this.player.y = clamp(this.planeY, 260, WORLD_SIZE - 260);
    this.showBanner('DEPLOYING CHUTE — STEER TO COMPOUND', 2.4);
    this.emitHud();
  }

  public setTouchFiring(active: boolean): void {
    soundEngine.unlock();
    this.touchFiring = active;
  }

  public applyFireDragAim(dx: number, dy: number): void {
    if (!this.player.alive || this.player.inPlane) return;
    const sens = 0.0085 * this.settings.sensitivity;
    const delta = dx * sens - dy * sens * 0.45;
    this.player.angle = normalizeAngle(this.player.angle + delta);
    const speed = Math.hypot(dx, dy);
    if (speed > 4) {
      this.dragAimImpulse = Math.min(1, this.dragAimImpulse + speed * 0.035);
    }
  }

  public deployShield(): void {
    soundEngine.unlock();
    this.tryDeployShield(this.player);
    this.emitHud();
  }

  public useSkill(): void {
    soundEngine.unlock();
    this.tryUseSkill(this.player);
    this.emitHud();
  }

  public useMedkit(): void {
    soundEngine.unlock();
    this.tryStartHeal(this.player);
    this.emitHud();
  }

  public reload(): void {
    soundEngine.unlock();
    this.tryStartReload(this.player);
    this.emitHud();
  }

  public selectSlot(slot: 0 | 1 | 2): void {
    soundEngine.unlock();
    if (!this.player.alive || this.player.inPlane || this.player.parachuting) return;
    if (slot === 1 && !this.player.slots[1]) return;
    if (this.player.activeSlot === slot) return;
    this.player.activeSlot = slot;
    this.player.reloadTimer = 0;
    soundEngine.playUiClick();
    this.emitHud();
  }

  public toggleSprint(): void {
    soundEngine.unlock();
    this.sprintToggled = !this.sprintToggled;
    this.emitHud();
  }

  public pickupNearbyWeapon(): void {
    soundEngine.unlock();
    if (!this.player.alive || this.player.inPlane || this.player.parachuting) return;
    const nearby = this.findNearbyWeaponLoot(this.player);
    if (!nearby || !nearby.weaponId) return;
    this.equipLootWeapon(this.player, nearby);
    soundEngine.playPickup();
    this.emitHud();
  }

  // --- Event Listeners ---

  private handleResize = (): void => {
    const rect = this.canvas.getBoundingClientRect();
    this.viewW = Math.max(320, rect.width || window.innerWidth);
    this.viewH = Math.max(240, rect.height || window.innerHeight);
    const maxDpr = this.settings.graphicsQuality === 'high' ? 2 : 1;
    const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
    this.canvas.width = Math.floor(this.viewW * dpr);
    this.canvas.height = Math.floor(this.viewH * dpr);
    this.ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  };

  private handleKeyDown = (e: KeyboardEvent): void => {
    if (e.code === 'Escape') {
      this.callbacks.onPauseRequest();
      return;
    }
    if (this.paused || this.ended) return;

    soundEngine.unlock();
    this.keys.add(e.code);

    if (e.code === 'Space') {
      e.preventDefault();
      if (this.player.inPlane) {
        this.dropFromPlane();
      } else {
        this.deployShield();
      }
    } else if (e.code === 'KeyE' || e.code === 'KeyG') {
      this.deployShield();
    } else if (e.code === 'KeyQ') {
      this.useSkill();
    } else if (e.code === 'KeyH' || e.code === 'Digit4') {
      this.useMedkit();
    } else if (e.code === 'KeyR') {
      this.reload();
    } else if (e.code === 'Digit1') {
      this.selectSlot(0);
    } else if (e.code === 'Digit2') {
      this.selectSlot(1);
    } else if (e.code === 'Digit3') {
      this.selectSlot(2);
    } else if (e.code === 'KeyF') {
      if (this.player.inPlane) {
        this.dropFromPlane();
      } else {
        this.pickupNearbyWeapon();
      }
    }
  };

  private handleKeyUp = (e: KeyboardEvent): void => {
    this.keys.delete(e.code);
  };

  private handleBlur = (): void => {
    this.keys.clear();
    this.mouseDown = false;
    this.touchFiring = false;
    this.touchMoveId = null;
    this.touchAimId = null;
    this.joyVecX = 0;
    this.joyVecY = 0;
  };

  private handleMouseMove = (e: MouseEvent): void => {
    const rect = this.canvas.getBoundingClientRect();
    const prevX = this.mouseScreenX;
    const prevY = this.mouseScreenY;
    this.mouseScreenX = e.clientX - rect.left;
    this.mouseScreenY = e.clientY - rect.top;
    this.usingMouse = true;
    const moveSpeed = Math.hypot(this.mouseScreenX - prevX, this.mouseScreenY - prevY);
    if (moveSpeed > 9 && !this.player.inPlane) {
      this.dragAimImpulse = Math.min(1, this.dragAimImpulse + moveSpeed * 0.015);
    }
  };

  private handleMouseDown = (e: MouseEvent): void => {
    if (e.button !== 0 || this.paused || this.ended) return;
    soundEngine.unlock();
    this.usingMouse = true;

    if (this.player.inPlane) {
      const world = this.screenToWorld(e.clientX, e.clientY);
      this.dropTargetX = clamp(world.x, 260, WORLD_SIZE - 260);
      this.dropTargetY = clamp(world.y, 260, WORLD_SIZE - 260);
      this.hasDropTarget = true;
      this.dropFromPlane();
      return;
    }

    this.mouseDown = true;
  };

  private handleMouseUp = (e: MouseEvent): void => {
    if (e.button === 0) {
      this.mouseDown = false;
    }
  };

  private handleWheel = (e: WheelEvent): void => {
    if (this.paused || this.ended || this.player.inPlane) return;
    const slots: Array<0 | 1 | 2> = this.player.slots[1] ? [0, 1, 2] : [0, 2];
    const idx = slots.indexOf(this.player.activeSlot);
    const nextIdx = (idx + (e.deltaY > 0 ? 1 : -1) + slots.length) % slots.length;
    this.selectSlot(slots[nextIdx]);
  };

  private handlePointerDown = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch' || this.paused || this.ended) return;
    soundEngine.unlock();
    this.usingMouse = false;

    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (this.player.inPlane) {
      const world = this.screenToWorld(e.clientX, e.clientY);
      this.dropTargetX = clamp(world.x, 260, WORLD_SIZE - 260);
      this.dropTargetY = clamp(world.y, 260, WORLD_SIZE - 260);
      this.hasDropTarget = true;
      this.dropFromPlane();
      return;
    }

    if (x < this.viewW * 0.48 && this.touchMoveId === null) {
      this.touchMoveId = e.pointerId;
      this.joyOriginX = x;
      this.joyOriginY = y;
      this.joyKnobX = x;
      this.joyKnobY = y;
      this.joyVecX = 0;
      this.joyVecY = 0;
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore capture errors
      }
    } else if (x >= this.viewW * 0.48 && this.touchAimId === null) {
      this.touchAimId = e.pointerId;
      this.aimLastX = x;
      this.aimLastY = y;
      // Also orient toward tapped point smoothly if tap is clear of center
      const world = this.screenToWorld(e.clientX, e.clientY);
      const dist = Math.hypot(world.x - this.player.x, world.y - this.player.y);
      if (dist > 36) {
        this.player.angle = Math.atan2(world.y - this.player.y, world.x - this.player.x);
      }
      try {
        this.canvas.setPointerCapture(e.pointerId);
      } catch {
        // ignore capture errors
      }
    }
  };

  private handlePointerMove = (e: PointerEvent): void => {
    if (e.pointerType !== 'touch' || this.paused || this.ended) return;
    const rect = this.canvas.getBoundingClientRect();
    const x = e.clientX - rect.left;
    const y = e.clientY - rect.top;

    if (e.pointerId === this.touchMoveId) {
      const maxR = 54;
      const dx = x - this.joyOriginX;
      const dy = y - this.joyOriginY;
      const dist = Math.hypot(dx, dy);
      const clamped = Math.min(dist, maxR);
      const ang = Math.atan2(dy, dx);
      this.joyKnobX = this.joyOriginX + Math.cos(ang) * clamped;
      this.joyKnobY = this.joyOriginY + Math.sin(ang) * clamped;
      this.joyVecX = dist > 5 ? (Math.cos(ang) * clamped) / maxR : 0;
      this.joyVecY = dist > 5 ? (Math.sin(ang) * clamped) / maxR : 0;
    } else if (e.pointerId === this.touchAimId) {
      const dx = x - this.aimLastX;
      const dy = y - this.aimLastY;
      this.aimLastX = x;
      this.aimLastY = y;

      // Drag right screen to aim directly in 360 degrees
      const world = this.screenToWorld(e.clientX, e.clientY);
      const targetAngle = Math.atan2(world.y - this.player.y, world.x - this.player.x);
      const blend = clamp(0.28 * this.settings.sensitivity, 0.14, 0.55);
      this.player.angle = lerpAngle(this.player.angle, targetAngle, blend);

      const dragSpeed = Math.hypot(dx, dy);
      if (dragSpeed > 5) {
        this.dragAimImpulse = Math.min(1, this.dragAimImpulse + dragSpeed * 0.03);
      }
    }
  };

  private handlePointerUp = (e: PointerEvent): void => {
    if (e.pointerId === this.touchMoveId) {
      this.touchMoveId = null;
      this.joyVecX = 0;
      this.joyVecY = 0;
    }
    if (e.pointerId === this.touchAimId) {
      this.touchAimId = null;
    }
  };

  private bindEvents(): void {
    window.addEventListener('resize', this.handleResize);
    window.addEventListener('keydown', this.handleKeyDown);
    window.addEventListener('keyup', this.handleKeyUp);
    window.addEventListener('blur', this.handleBlur);
    this.canvas.addEventListener('mousemove', this.handleMouseMove);
    this.canvas.addEventListener('mousedown', this.handleMouseDown);
    window.addEventListener('mouseup', this.handleMouseUp);
    this.canvas.addEventListener('wheel', this.handleWheel, { passive: true });
    this.canvas.addEventListener('pointerdown', this.handlePointerDown);
    window.addEventListener('pointermove', this.handlePointerMove);
    window.addEventListener('pointerup', this.handlePointerUp);
    window.addEventListener('pointercancel', this.handlePointerUp);
  }

  private unbindEvents(): void {
    window.removeEventListener('resize', this.handleResize);
    window.removeEventListener('keydown', this.handleKeyDown);
    window.removeEventListener('keyup', this.handleKeyUp);
    window.removeEventListener('blur', this.handleBlur);
    this.canvas.removeEventListener('mousemove', this.handleMouseMove);
    this.canvas.removeEventListener('mousedown', this.handleMouseDown);
    window.removeEventListener('mouseup', this.handleMouseUp);
    this.canvas.removeEventListener('wheel', this.handleWheel);
    this.canvas.removeEventListener('pointerdown', this.handlePointerDown);
    window.removeEventListener('pointermove', this.handlePointerMove);
    window.removeEventListener('pointerup', this.handlePointerUp);
    window.removeEventListener('pointercancel', this.handlePointerUp);
  }

  private screenToWorld(clientX: number, clientY: number): { x: number; y: number } {
    const rect = this.canvas.getBoundingClientRect();
    const sx = clientX - rect.left;
    const sy = clientY - rect.top;
    return {
      x: this.camX + (sx - this.viewW / 2) / this.camZoom,
      y: this.camY + (sy - this.viewH / 2) / this.camZoom,
    };
  }

  // --- Main Loop ---

  private loop = (now: number): void => {
    if (!this.running) return;
    const rawDt = (now - this.lastTimestamp) / 1000;
    this.lastTimestamp = now;
    const dt = Math.min(Math.max(rawDt, 0.001), 0.05);

    if (!this.paused) {
      if (this.hitstopTimer > 0) {
        this.hitstopTimer -= dt;
      } else {
        this.update(dt);
      }
    }

    this.render();
    this.rafId = requestAnimationFrame(this.loop);
  };

  private update(dt: number): void {
    this.matchTime += dt;

    if (this.bannerTimer > 0) {
      this.bannerTimer -= dt;
      if (this.bannerTimer <= 0) this.bannerMessage = null;
    }

    if (this.hitmarkerTimer > 0) {
      this.hitmarkerTimer -= dt;
      if (this.hitmarkerTimer <= 0) this.hitmarkerType = 'none';
    }

    this.playerDamageVignette = Math.max(0, this.playerDamageVignette - dt * 1.6);
    this.dragAimImpulse = Math.max(0, this.dragAimImpulse - dt * 2.4);
    this.shakeMag = Math.max(0, this.shakeMag - dt * 28);

    // Update plane trajectory
    if (this.planeProgress < 1.15) {
      this.planeProgress += dt / 5.4;
      this.planeX = this.planeStartX + (this.planeEndX - this.planeStartX) * this.planeProgress;
      this.planeY = this.planeStartY + (this.planeEndY - this.planeStartY) * this.planeProgress;

      if (this.player.inPlane) {
        this.player.x = this.planeX;
        this.player.y = this.planeY;
        if (this.planeProgress >= 0.72) {
          this.dropFromPlane();
        }
      }
    }

    // Update Safe Zone
    this.updateZone(dt);

    // Update all combatants
    for (const c of this.combatants) {
      if (!c.alive) continue;
      this.updateCombatant(c, dt);
    }

    // Update bullets
    this.updateBullets(dt);

    // Update energy shields
    this.updateShields(dt);

    // Update particles, floating numbers, recon waves, gun pings
    this.updateEffects(dt);

    // Building roof transparency fade when player enters
    for (const b of this.map.buildings) {
      const inside =
        !this.player.inPlane &&
        !this.player.parachuting &&
        this.player.x > b.x + 4 &&
        this.player.x < b.x + b.w - 4 &&
        this.player.y > b.y + 4 &&
        this.player.y < b.y + b.h - 4;
      const targetAlpha = inside ? 0.14 : 1;
      b.roofAlpha += (targetAlpha - b.roofAlpha) * Math.min(1, dt * 10);
    }

    // Update camera smoothly
    this.updateCamera(dt);

    // Check victory / defeat
    this.checkMatchEnd();

    // Throttled HUD updates (~16Hz)
    this.hudEmitAccum += dt;
    if (this.hudEmitAccum >= 0.06) {
      this.hudEmitAccum = 0;
      this.emitHud();
    }
  }

  private updateZone(dt: number): void {
    const z = this.zone;
    if (z.phase >= ZONE_PHASES.length) return;
    const phaseCfg = ZONE_PHASES[z.phase];
    z.dps = phaseCfg.dps;
    z.timer -= dt;

    if (!z.shrinking) {
      if (z.timer <= 0) {
        z.shrinking = true;
        z.timer = phaseCfg.shrink;
        this.zoneStartX = z.currentX;
        this.zoneStartY = z.currentY;
        this.zoneStartRadius = z.currentRadius;
        this.showBanner('SAFE ZONE SHRINKING — MOVE INWARD', 2.8);
      }
    } else {
      const progress = clamp(1 - z.timer / phaseCfg.shrink, 0, 1);
      z.currentX = this.zoneStartX + (z.nextX - this.zoneStartX) * progress;
      z.currentY = this.zoneStartY + (z.nextY - this.zoneStartY) * progress;
      z.currentRadius =
        this.zoneStartRadius + (z.nextRadius - this.zoneStartRadius) * progress;

      if (z.timer <= 0) {
        z.phase++;
        if (z.phase < ZONE_PHASES.length) {
          const nextCfg = ZONE_PHASES[z.phase];
          z.shrinking = false;
          z.timer = nextCfg.wait;
          const maxOffset = Math.max(0, z.currentRadius - nextCfg.targetRadius) * 0.55;
          const randAng = Math.random() * Math.PI * 2;
          const randR = Math.random() * maxOffset;
          z.nextX = clamp(
            z.currentX + Math.cos(randAng) * randR,
            340,
            WORLD_SIZE - 340
          );
          z.nextY = clamp(
            z.currentY + Math.sin(randAng) * randR,
            340,
            WORLD_SIZE - 340
          );
          z.nextRadius = nextCfg.targetRadius;
        } else {
          z.shrinking = false;
          z.timer = 0;
        }
      }
    }

    // Apply outside-zone damage every 0.5s
    this.zoneTickAccum += dt;
    if (this.zoneTickAccum >= 0.5) {
      this.zoneTickAccum -= 0.5;
      for (const c of this.combatants) {
        if (!c.alive || c.inPlane || c.parachuting) continue;
        const dist = Math.hypot(c.x - z.currentX, c.y - z.currentY);
        if (dist > z.currentRadius) {
          c.hp -= z.dps * 0.5;
          if (c.isPlayer) {
            this.playerDamageVignette = Math.min(0.65, this.playerDamageVignette + 0.25);
          }
          if (c.hp <= 0) {
            this.killCombatant(c, null, 'Storm Zone', false);
          }
        }
      }
    }
  }

  private updateCombatant(c: Combatant, dt: number): void {
    // Cooldowns & status timers
    c.fireCooldown = Math.max(0, c.fireCooldown - dt);
    c.meleeSwingTimer = Math.max(0, c.meleeSwingTimer - dt);
    c.skillCooldown = Math.max(0, c.skillCooldown - dt);
    c.skillActiveTimer = Math.max(0, c.skillActiveTimer - dt);
    c.dashTimer = Math.max(0, c.dashTimer - dt);
    c.hitFlash = Math.max(0, c.hitFlash - dt * 5);
    c.muzzleFlash = Math.max(0, c.muzzleFlash - dt * 16);
    c.recoilBloom = Math.max(0, c.recoilBloom - dt * 0.22);
    c.revealedTimer = Math.max(0, c.revealedTimer - dt);

    // Quick Heal regeneration
    if (c.regenTimer > 0) {
      c.regenTimer = Math.max(0, c.regenTimer - dt);
      c.hp = Math.min(c.maxHp, c.hp + 8.5 * dt);
      if (Math.random() < dt * 10) {
        this.spawnParticle(
          c.x + (Math.random() - 0.5) * 20,
          c.y + (Math.random() - 0.5) * 20,
          0,
          -26,
          4,
          '#10b981',
          0.45,
          'circle'
        );
      }
    }

    // Dash trail particles
    if (c.dashTimer > 0 && Math.random() < dt * 24) {
      this.spawnParticle(
        c.x - Math.cos(c.angle) * 10,
        c.y - Math.sin(c.angle) * 10,
        (Math.random() - 0.5) * 30,
        (Math.random() - 0.5) * 30,
        6,
        '#f59e0b',
        0.3,
        'circle'
      );
    }

    // Plane phase for bots
    if (c.inPlane) {
      c.x = this.planeX;
      c.y = this.planeY;
      if (!c.isPlayer) {
        c.aiDropDelay -= dt;
        if (c.aiDropDelay <= 0 || this.planeProgress >= 0.85) {
          c.inPlane = false;
          c.parachuting = true;
          c.altitude = 1;
          c.x = clamp(this.planeX + (Math.random() - 0.5) * 60, 260, WORLD_SIZE - 260);
          c.y = clamp(this.planeY + (Math.random() - 0.5) * 60, 260, WORLD_SIZE - 260);
        }
      }
      return;
    }

    // Parachute descent phase
    if (c.parachuting) {
      c.altitude -= dt / 2.9;
      let moveX = 0;
      let moveY = 0;
      if (c.isPlayer) {
        const input = this.getPlayerMoveInput();
        if (Math.hypot(input.x, input.y) > 0.1) {
          this.hasDropTarget = false;
          moveX = input.x;
          moveY = input.y;
        } else if (this.hasDropTarget) {
          const dx = this.dropTargetX - c.x;
          const dy = this.dropTargetY - c.y;
          const d = Math.hypot(dx, dy);
          if (d > 24) {
            moveX = dx / d;
            moveY = dy / d;
          }
        }
      } else {
        const dx = c.aiTargetX - c.x;
        const dy = c.aiTargetY - c.y;
        const d = Math.hypot(dx, dy);
        if (d > 20) {
          moveX = dx / d;
          moveY = dy / d;
        }
      }

      const glideSpeed = 290;
      c.x = clamp(c.x + moveX * glideSpeed * dt, 220, WORLD_SIZE - 220);
      c.y = clamp(c.y + moveY * glideSpeed * dt, 220, WORLD_SIZE - 220);
      if (Math.hypot(moveX, moveY) > 0.1) {
        c.angle = Math.atan2(moveY, moveX);
      }

      if (c.altitude <= 0) {
        c.altitude = 0;
        c.parachuting = false;
        this.resolveObstacleCollisions(c);
        this.spawnRing(c.x, c.y, 38, 'rgba(248, 250, 252, 0.5)');
        if (c.isPlayer) {
          this.showBanner('LANDED — ELIMINATE ALL HOSTILES', 2.4);
          this.emitHud();
        }
      }
      return;
    }

    // Reload timer
    if (c.reloadTimer > 0) {
      const reloadRate = c.dashTimer > 0 ? 1.85 : 1;
      c.reloadTimer -= dt * reloadRate;
      if (c.reloadTimer <= 0) {
        this.finishReload(c);
      }
    }

    // Medkit healing timer
    if (c.healTimer > 0) {
      c.healTimer -= dt;
      if (c.healTimer <= 0) {
        c.hp = Math.min(c.maxHp, c.hp + 60);
        c.medkits = Math.max(0, c.medkits - 1);
        this.spawnRing(c.x, c.y, 44, '#10b981');
        if (c.isPlayer) {
          soundEngine.playHealComplete();
          this.spawnFloatingNumber(c.x, c.y - 24, '+60 HP', '#34d399', false);
        }
      }
    }

    c.prevAngle = c.angle;

    if (c.isPlayer) {
      this.updatePlayerControl(c, dt);
    } else {
      this.updateBotAI(c, dt);
    }

    c.angularVelocity = Math.abs(normalizeAngle(c.angle - c.prevAngle)) / Math.max(dt, 0.001);

    // Move & collide with arena walls, trees, and energy shields
    c.x += c.vx * dt;
    c.y += c.vy * dt;
    c.x = clamp(c.x, 185, WORLD_SIZE - 185);
    c.y = clamp(c.y, 185, WORLD_SIZE - 185);
    this.resolveObstacleCollisions(c);

    // Auto-loot walkover pickups
    this.checkAutoLoot(c);
  }

  private getPlayerMoveInput(): { x: number; y: number; wantsSprint: boolean } {
    let mx = 0;
    let my = 0;
    if (this.keys.has('KeyW') || this.keys.has('ArrowUp')) my -= 1;
    if (this.keys.has('KeyS') || this.keys.has('ArrowDown')) my += 1;
    if (this.keys.has('KeyA') || this.keys.has('ArrowLeft')) mx -= 1;
    if (this.keys.has('KeyD') || this.keys.has('ArrowRight')) mx += 1;

    let wantsSprint = this.keys.has('ShiftLeft') || this.keys.has('ShiftRight') || this.sprintToggled;

    if (this.touchMoveId !== null && (Math.abs(this.joyVecX) > 0.05 || Math.abs(this.joyVecY) > 0.05)) {
      mx = this.joyVecX;
      my = this.joyVecY;
      if (Math.hypot(mx, my) > 0.84) {
        wantsSprint = true;
      }
    }

    const len = Math.hypot(mx, my);
    if (len > 1) {
      mx /= len;
      my /= len;
    }

    return { x: mx, y: my, wantsSprint };
  }

  private updatePlayerControl(p: Combatant, dt: number): void {
    const move = this.getPlayerMoveInput();
    const activeWeapon = this.getActiveWeapon(p);
    const charCfg = CHARACTERS[p.characterId];

    // Aim with mouse on desktop
    if (this.usingMouse && this.touchAimId === null) {
      const worldX = this.camX + (this.mouseScreenX - this.viewW / 2) / this.camZoom;
      const worldY = this.camY + (this.mouseScreenY - this.viewH / 2) / this.camZoom;
      p.angle = Math.atan2(worldY - p.y, worldX - p.x);
    }

    const isMoving = Math.hypot(move.x, move.y) > 0.08;
    const isFiring = this.mouseDown || this.touchFiring;

    // Cancel medkit if firing or sprinting fast
    if (p.healTimer > 0 && isFiring) {
      p.healTimer = 0;
    }

    p.sprinting = move.wantsSprint && isMoving && !isFiring && p.healTimer <= 0;

    let speed = charCfg.baseSpeed * activeWeapon.moveSpeedMult;
    if (p.sprinting) speed *= 1.26;
    if (p.dashTimer > 0) speed *= 1.55;
    if (p.healTimer > 0) speed *= 0.48;

    const targetVx = move.x * speed;
    const targetVy = move.y * speed;
    const accel = Math.min(1, dt * 15);
    p.vx += (targetVx - p.vx) * accel;
    p.vy += (targetVy - p.vy) * accel;

    if (isFiring) {
      this.tryFire(p);
    }
  }

  private updateBotAI(bot: Combatant, dt: number): void {
    bot.aiDecisionTimer -= dt;
    const distFromZone = Math.hypot(bot.x - this.zone.currentX, bot.y - this.zone.currentY);
    const outsideSafeTarget = distFromZone > Math.max(80, this.zone.currentRadius - 75);

    // Find nearest visible enemy
    let bestEnemy: Combatant | null = null;
    let bestDist = 560;
    for (const other of this.combatants) {
      if (other.id === bot.id || !other.alive || other.inPlane || other.parachuting) continue;
      const d = Math.hypot(other.x - bot.x, other.y - bot.y);
      if (d < bestDist && this.hasLineOfSight(bot.x, bot.y, other.x, other.y)) {
        bestDist = d;
        bestEnemy = other;
      }
    }

    if (bot.aiDecisionTimer <= 0) {
      bot.aiDecisionTimer = 0.45 + Math.random() * 0.4;
      if (Math.random() < 0.35) bot.aiStrafeDir *= -1;

      if (bot.hp < 44 && bot.medkits > 0 && bot.healTimer <= 0) {
        bot.aiState = 'heal';
        if (bestEnemy && bot.shieldCharges > 0 && bestDist < 360) {
          bot.angle = Math.atan2(bestEnemy.y - bot.y, bestEnemy.x - bot.x);
          this.tryDeployShield(bot);
        }
        this.tryStartHeal(bot);
      } else if (outsideSafeTarget) {
        bot.aiState = 'roam';
        const ang = Math.atan2(this.zone.nextY - bot.y, this.zone.nextX - bot.x);
        bot.aiTargetX = clamp(
          this.zone.nextX + Math.cos(ang + (Math.random() - 0.5)) * 120,
          260,
          WORLD_SIZE - 260
        );
        bot.aiTargetY = clamp(
          this.zone.nextY + Math.sin(ang + (Math.random() - 0.5)) * 120,
          260,
          WORLD_SIZE - 260
        );
      } else if (bestEnemy) {
        bot.aiState = 'engage';
        bot.aiEnemyId = bestEnemy.id;
        // Occasionally trigger character skill
        if (bot.skillCooldown <= 0 && Math.random() < 0.22) {
          this.tryUseSkill(bot);
        }
        // Occasionally deploy energy shield under heavy fire
        if (bot.hp < 60 && bot.shieldCharges > 0 && Math.random() < 0.25 && bestDist < 340) {
          bot.angle = Math.atan2(bestEnemy.y - bot.y, bestEnemy.x - bot.x);
          this.tryDeployShield(bot);
        }
      } else {
        // Look for nearby unpicked loot or roam toward safe zone
        const nearbyLoot = this.map.loot.find(
          (l) => !l.picked && Math.hypot(l.x - bot.x, l.y - bot.y) < 340
        );
        if (nearbyLoot && Math.random() < 0.65) {
          bot.aiState = 'loot';
          bot.aiTargetX = nearbyLoot.x;
          bot.aiTargetY = nearbyLoot.y;
        } else {
          bot.aiState = 'roam';
          const r = Math.max(90, Math.min(this.zone.currentRadius * 0.72, 680));
          const a = Math.random() * Math.PI * 2;
          bot.aiTargetX = clamp(this.zone.currentX + Math.cos(a) * r, 260, WORLD_SIZE - 260);
          bot.aiTargetY = clamp(this.zone.currentY + Math.sin(a) * r, 260, WORLD_SIZE - 260);
        }
      }
    }

    const activeWeapon = this.getActiveWeapon(bot);
    const charCfg = CHARACTERS[bot.characterId];
    let speed = charCfg.baseSpeed * activeWeapon.moveSpeedMult * 0.88;
    if (bot.dashTimer > 0) speed *= 1.45;
    if (bot.healTimer > 0) speed *= 0.45;

    let moveX = 0;
    let moveY = 0;

    if (bot.aiState === 'engage' && bestEnemy) {
      const dx = bestEnemy.x - bot.x;
      const dy = bestEnemy.y - bot.y;
      const dist = Math.hypot(dx, dy);
      const aimAngle = Math.atan2(dy, dx);
      // Slight human-like aim tracking with small inaccuracy
      const aimSpeed = 6.5 * bot.aiSkillBias;
      bot.angle = lerpAngle(bot.angle, aimAngle, Math.min(1, dt * aimSpeed));

      const preferredRange =
        activeWeapon.id === 'shotgun'
          ? 145
          : activeWeapon.id === 'smg'
            ? 220
            : activeWeapon.id === 'sniper'
              ? 420
              : 290;

      const strafeAng = aimAngle + (Math.PI / 2) * bot.aiStrafeDir;
      moveX += Math.cos(strafeAng) * 0.75;
      moveY += Math.sin(strafeAng) * 0.75;

      if (dist > preferredRange + 55) {
        moveX += (dx / dist) * 0.7;
        moveY += (dy / dist) * 0.7;
      } else if (dist < preferredRange - 65) {
        moveX -= (dx / dist) * 0.6;
        moveY -= (dy / dist) * 0.6;
      }

      // Burst firing cadence
      if (bot.aiPauseTimer > 0) {
        bot.aiPauseTimer -= dt;
      } else {
        const angleErr = Math.abs(normalizeAngle(aimAngle - bot.angle));
        if (angleErr < 0.24 && dist < activeWeapon.range * 0.92) {
          this.tryFire(bot);
          bot.aiBurstTimer += dt;
          if (bot.aiBurstTimer > 0.55 + Math.random() * 0.45) {
            bot.aiBurstTimer = 0;
            bot.aiPauseTimer = 0.35 + Math.random() * 0.35;
          }
        }
      }
    } else {
      const dx = bot.aiTargetX - bot.x;
      const dy = bot.aiTargetY - bot.y;
      const dist = Math.hypot(dx, dy);
      if (dist > 24) {
        moveX = dx / dist;
        moveY = dy / dist;
        // Obstacle avoidance nudge
        const aheadX = bot.x + moveX * 36;
        const aheadY = bot.y + moveY * 36;
        if (this.pointInAnyWall(aheadX, aheadY, 16)) {
          const perpAng = Math.atan2(moveY, moveX) + (Math.PI / 2) * bot.aiStrafeDir;
          moveX = Math.cos(perpAng);
          moveY = Math.sin(perpAng);
        }
        bot.angle = lerpAngle(bot.angle, Math.atan2(moveY, moveX), Math.min(1, dt * 6));
      }
    }

    const mLen = Math.hypot(moveX, moveY);
    if (mLen > 0.01) {
      moveX /= mLen;
      moveY /= mLen;
    }

    bot.vx += (moveX * speed - bot.vx) * Math.min(1, dt * 10);
    bot.vy += (moveY * speed - bot.vy) * Math.min(1, dt * 10);

    // Reload automatically when mag is empty
    const slot = bot.slots[bot.activeSlot];
    if (slot && slot.weaponId !== 'melee' && slot.ammoInMag <= 0 && bot.reloadTimer <= 0) {
      if (slot.reserveAmmo > 0) {
        this.tryStartReload(bot);
      } else if (bot.slots[1] && bot.activeSlot === 0) {
        bot.activeSlot = 1;
      } else {
        // Bots get a small emergency magazine resupply so late-game fights stay lively
        slot.reserveAmmo = WEAPONS[slot.weaponId].magSize;
        this.tryStartReload(bot);
      }
    }
  }

  private getActiveWeapon(c: Combatant) {
    const slot = c.slots[c.activeSlot] || c.slots[0];
    return WEAPONS[slot.weaponId];
  }

  private tryFire(c: Combatant): void {
    if (c.fireCooldown > 0 || c.reloadTimer > 0 || c.inPlane || c.parachuting) return;
    const slot = c.slots[c.activeSlot];
    if (!slot) return;
    const wCfg = WEAPONS[slot.weaponId];

    // Melee slash
    if (wCfg.id === 'melee') {
      c.fireCooldown = 1 / wCfg.fireRate;
      c.meleeSwingTimer = 0.22;
      if (c.isPlayer || this.distanceToPlayer(c.x, c.y) < 550) {
        soundEngine.playShot('melee', this.soundFalloff(c.x, c.y));
      }
      this.performMeleeHit(c);
      return;
    }

    if (slot.ammoInMag <= 0) {
      this.tryStartReload(c);
      return;
    }

    slot.ammoInMag--;
    c.fireCooldown = 1 / wCfg.fireRate;
    c.muzzleFlash = 1;

    const barrelX = c.x + Math.cos(c.angle) * (c.radius + wCfg.barrelLength * 0.55);
    const barrelY = c.y + Math.sin(c.angle) * (c.radius + wCfg.barrelLength * 0.55);

    const botPenalty = c.isPlayer ? 1 : 1.75 / c.aiSkillBias;
    const dragBonus =
      c.isPlayer && (this.dragAimImpulse > 0.24 || wCfg.id === 'sniper' || c.recoilBloom < 0.015);

    for (let i = 0; i < wCfg.pellets; i++) {
      const spreadAngle =
        (Math.random() - 0.5) * (wCfg.spread + c.recoilBloom) * botPenalty * 2;
      const shotAngle = c.angle + spreadAngle;
      this.bullets.push({
        id: this.nextId++,
        ownerId: c.id,
        weaponId: wCfg.id,
        x: barrelX,
        y: barrelY,
        prevX: c.x,
        prevY: c.y,
        vx: Math.cos(shotAngle) * wCfg.bulletSpeed,
        vy: Math.sin(shotAngle) * wCfg.bulletSpeed,
        damage: wCfg.damage,
        headshotMult: wCfg.headshotMult,
        rangeLeft: wCfg.range,
        color: wCfg.color,
        dragBonus,
        alive: true,
      });
    }

    c.recoilBloom = Math.min(0.14, c.recoilBloom + wCfg.recoilKick);

    // Sound & camera kick
    const vol = c.isPlayer ? 1 : this.soundFalloff(c.x, c.y) * 0.72;
    if (vol > 0.06) {
      soundEngine.playShot(wCfg.id, vol);
    }

    if (c.isPlayer) {
      this.shakeMag = Math.min(
        11,
        this.shakeMag + (wCfg.id === 'shotgun' ? 5.2 : wCfg.id === 'sniper' ? 6.5 : 1.6)
      );
    }

    // Gun ping on minimap
    this.gunPings.push({ x: c.x, y: c.y, life: 0.75 });

    // Shell casing & muzzle spark (High graphics)
    if (this.settings.graphicsQuality === 'high') {
      const ejectAng = c.angle + Math.PI / 2 + (Math.random() - 0.5) * 0.5;
      this.spawnParticle(
        c.x + Math.cos(c.angle) * 8,
        c.y + Math.sin(c.angle) * 8,
        Math.cos(ejectAng) * (55 + Math.random() * 45),
        Math.sin(ejectAng) * (55 + Math.random() * 45),
        3.2,
        '#facc15',
        0.45,
        'shell'
      );
    }

    if (slot.ammoInMag <= 0 && slot.reserveAmmo > 0) {
      this.tryStartReload(c);
    }
  }

  private performMeleeHit(attacker: Combatant): void {
    const reach = 74;
    // Hit enemies in frontal arc
    for (const target of this.combatants) {
      if (target.id === attacker.id || !target.alive || target.inPlane || target.parachuting)
        continue;
      const dx = target.x - attacker.x;
      const dy = target.y - attacker.y;
      const dist = Math.hypot(dx, dy);
      if (dist <= reach + target.radius) {
        const angDiff = Math.abs(normalizeAngle(Math.atan2(dy, dx) - attacker.angle));
        if (angDiff <= 1.05) {
          this.applyDamage(attacker, target, WEAPONS.melee.damage, false, 'Ridge Blade');
        }
      }
    }

    // Smash nearby energy shields cleanly
    for (const shield of this.shields) {
      const dist = Math.hypot(shield.cx - attacker.x, shield.cy - attacker.y);
      if (dist <= reach + 34) {
        this.damageShield(shield, 115, shield.cx, shield.cy);
      }
    }
  }

  private tryStartReload(c: Combatant): void {
    if (c.reloadTimer > 0 || c.inPlane || c.parachuting) return;
    const slot = c.slots[c.activeSlot];
    if (!slot || slot.weaponId === 'melee') return;
    const wCfg = WEAPONS[slot.weaponId];
    if (slot.ammoInMag >= wCfg.magSize || slot.reserveAmmo <= 0) return;

    c.reloadDuration = wCfg.reloadTime;
    c.reloadTimer = wCfg.reloadTime;
    c.healTimer = 0;
    if (c.isPlayer) {
      soundEngine.playReload();
    }
  }

  private finishReload(c: Combatant): void {
    const slot = c.slots[c.activeSlot];
    if (!slot || slot.weaponId === 'melee') return;
    const wCfg = WEAPONS[slot.weaponId];
    const needed = wCfg.magSize - slot.ammoInMag;
    const loaded = Math.min(needed, slot.reserveAmmo);
    slot.ammoInMag += loaded;
    slot.reserveAmmo -= loaded;
    c.reloadTimer = 0;
  }

  private tryStartHeal(c: Combatant): void {
    if (c.inPlane || c.parachuting || c.healTimer > 0) return;
    if (c.medkits <= 0 || c.hp >= c.maxHp) return;
    c.healDuration = 2.4;
    c.healTimer = 2.4;
    c.reloadTimer = 0;
    if (c.isPlayer) {
      soundEngine.playUiClick();
    }
  }

  private tryDeployShield(c: Combatant): void {
    if (c.inPlane || c.parachuting || !c.alive) return;
    if (c.shieldCharges <= 0) return;

    c.shieldCharges--;
    const dist = 56;
    const cx = clamp(c.x + Math.cos(c.angle) * dist, 200, WORLD_SIZE - 200);
    const cy = clamp(c.y + Math.sin(c.angle) * dist, 200, WORLD_SIZE - 200);

    // Build a curved 3-segment tactical Gloo-Wall energy arc facing the enemy
    const arcRadius = 56;
    const centerArcX = cx - Math.cos(c.angle) * 20;
    const centerArcY = cy - Math.sin(c.angle) * 20;
    const spreadHalf = 0.82;
    const pts: Array<{ x: number; y: number }> = [];
    for (let i = 0; i <= 3; i++) {
      const a = c.angle - spreadHalf + (i / 3) * (spreadHalf * 2);
      pts.push({
        x: centerArcX + Math.cos(a) * arcRadius,
        y: centerArcY + Math.sin(a) * arcRadius,
      });
    }
    const segments: EnergyShieldSegment[] = [];
    for (let i = 0; i < 3; i++) {
      segments.push({ x1: pts[i].x, y1: pts[i].y, x2: pts[i + 1].x, y2: pts[i + 1].y });
    }

    this.shields.push({
      id: this.nextId++,
      ownerId: c.id,
      cx,
      cy,
      angle: c.angle,
      hp: 260,
      maxHp: 260,
      life: 22,
      maxLife: 22,
      deployAnim: 0,
      segments,
      hitFlash: 0,
    });

    if (c.isPlayer || this.distanceToPlayer(cx, cy) < 620) {
      soundEngine.playShieldDeploy();
    }
    this.spawnRing(cx, cy, 48, '#22d3ee');
  }

  private tryUseSkill(c: Combatant): void {
    if (c.inPlane || c.parachuting || !c.alive || c.skillCooldown > 0) return;
    const cfg = CHARACTERS[c.characterId];
    c.skillCooldown = cfg.cooldown;

    if (c.characterId === 'kestrel') {
      // Speed Dash
      c.dashTimer = 3.2;
      c.skillActiveTimer = 3.2;
      c.vx += Math.cos(c.angle) * 320;
      c.vy += Math.sin(c.angle) * 320;
      this.spawnRing(c.x, c.y, 52, '#f59e0b');
      if (c.isPlayer) soundEngine.playSkill('dash');
    } else if (c.characterId === 'vesper') {
      // Recon Scan
      c.skillActiveTimer = 6.0;
      const scanRange = 740;
      this.reconWaves.push({ x: c.x, y: c.y, radius: 24, maxRadius: scanRange, alpha: 1 });
      let found = 0;
      for (const other of this.combatants) {
        if (other.id === c.id || !other.alive || other.inPlane) continue;
        if (Math.hypot(other.x - c.x, other.y - c.y) <= scanRange) {
          other.revealedTimer = 6.0;
          found++;
        }
      }
      if (c.isPlayer) {
        this.reconCount = found;
        soundEngine.playSkill('recon');
        this.showBanner(
          found > 0 ? `RECON SCAN: ${found} HOSTILE${found > 1 ? 'S' : ''} MARKED` : 'RECON SCAN: SECTOR CLEAR',
          2.2
        );
      }
    } else if (c.characterId === 'sora') {
      // Quick Heal
      c.skillActiveTimer = 3.0;
      c.regenTimer = 3.0;
      const gained = Math.min(c.maxHp - c.hp, 40);
      c.hp = Math.min(c.maxHp, c.hp + 40);
      this.spawnRing(c.x, c.y, 56, '#10b981');
      if (c.isPlayer) {
        soundEngine.playSkill('heal');
        if (gained > 0) {
          this.spawnFloatingNumber(c.x, c.y - 26, `+${Math.round(gained)} HP`, '#34d399', false);
        }
      }
    }
  }

  private updateBullets(dt: number): void {
    for (const b of this.bullets) {
      if (!b.alive) continue;
      b.prevX = b.x;
      b.prevY = b.y;
      const stepX = b.vx * dt;
      const stepY = b.vy * dt;
      b.x += stepX;
      b.y += stepY;
      b.rangeLeft -= Math.hypot(stepX, stepY);

      if (b.rangeLeft <= 0 || b.x < 120 || b.x > WORLD_SIZE - 120 || b.y < 120 || b.y > WORLD_SIZE - 120) {
        b.alive = false;
        continue;
      }

      // Check Energy Shield collision first
      let blocked = false;
      for (const shield of this.shields) {
        if (shield.hp <= 0) continue;
        for (const seg of shield.segments) {
          const hit = segmentsIntersect(
            b.prevX,
            b.prevY,
            b.x,
            b.y,
            seg.x1,
            seg.y1,
            seg.x2,
            seg.y2
          );
          if (hit.hit) {
            this.damageShield(shield, b.damage, hit.x, hit.y);
            b.alive = false;
            blocked = true;
            break;
          }
        }
        if (blocked) break;
      }
      if (blocked) continue;

      // Check Wall collision
      for (const w of this.map.allWalls) {
        if (segmentIntersectsRect(b.prevX, b.prevY, b.x, b.y, w)) {
          this.spawnSparks(b.x, b.y, '#cbd5e1', 4);
          b.alive = false;
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      // Check Tree trunk collision
      for (const t of this.map.trees) {
        const res = distToSegment(t.x, t.y, b.prevX, b.prevY, b.x, b.y);
        if (res.dist <= t.trunkRadius) {
          this.spawnSparks(res.cx, res.cy, '#a16207', 3);
          b.alive = false;
          blocked = true;
          break;
        }
      }
      if (blocked) continue;

      // Check Combatant hits
      const shooter = this.combatants.find((c) => c.id === b.ownerId) || null;
      for (const target of this.combatants) {
        if (target.id === b.ownerId || !target.alive || target.inPlane || target.parachuting)
          continue;

        const seg = distToSegment(target.x, target.y, b.prevX, b.prevY, b.x, b.y);
        if (seg.dist <= target.radius + 3.5) {
          // Precision / Drag-Aim Critical Headshot check!
          const corePrecision = seg.dist <= target.radius * 0.44;
          const dragCrit = b.dragBonus && seg.dist <= target.radius * 0.68;
          const isHeadshot =
            (shooter?.isPlayer ? corePrecision || dragCrit : seg.dist <= target.radius * 0.24);

          let dmg = b.damage;
          if (isHeadshot) {
            const helmetReduction = target.helmetTier * 0.1; // up to 30% headshot reduction
            dmg = Math.round(b.damage * b.headshotMult * (1 - helmetReduction));
          }

          this.applyDamage(shooter, target, dmg, isHeadshot, WEAPONS[b.weaponId].name);
          b.alive = false;
          break;
        }
      }
    }

    this.bullets = this.bullets.filter((b) => b.alive);
  }

  private applyDamage(
    attacker: Combatant | null,
    target: Combatant,
    rawDamage: number,
    isHeadshot: boolean,
    weaponName: string
  ): void {
    let finalDmg = rawDamage;

    // Armor absorbs a portion of body shots
    if (!isHeadshot && target.armor > 0) {
      const absorbRatio = 0.25 + target.armorTier * 0.08;
      const absorbed = Math.min(target.armor, Math.round(finalDmg * absorbRatio));
      target.armor -= absorbed;
      finalDmg = Math.max(4, finalDmg - absorbed);
    }

    target.hp -= finalDmg;
    target.hitFlash = 1;

    if (attacker) {
      attacker.damageDealt += finalDmg;
      if (isHeadshot) attacker.headshots++;
    }

    // Visual sparks & floating damage numbers
    this.spawnSparks(
      target.x,
      target.y,
      isHeadshot ? '#fbbf24' : '#f87171',
      isHeadshot ? 10 : 5
    );

    if (attacker?.isPlayer) {
      soundEngine.playHit(isHeadshot);
      this.hitmarkerType = target.hp <= 0 ? 'kill' : isHeadshot ? 'crit' : 'body';
      this.hitmarkerTimer = target.hp <= 0 ? 0.36 : 0.22;
      this.spawnFloatingNumber(
        target.x + (Math.random() - 0.5) * 18,
        target.y - 24,
        isHeadshot ? `CRIT ${finalDmg}!` : `${finalDmg}`,
        isHeadshot ? '#fbbf24' : '#f8fafc',
        isHeadshot
      );
      if (isHeadshot) {
        this.shakeMag = Math.min(10, this.shakeMag + 3.5);
        if (target.hp <= 0 || rawDamage >= 65) {
          this.hitstopTimer = 0.038; // Crisp 38ms impact hitstop
        }
      }
    } else if (target.isPlayer) {
      this.playerDamageVignette = Math.min(0.85, this.playerDamageVignette + 0.4);
      this.shakeMag = Math.min(10, this.shakeMag + 3.2);
    }

    if (target.hp <= 0) {
      this.killCombatant(target, attacker, weaponName, isHeadshot);
    }
  }

  private killCombatant(
    victim: Combatant,
    killer: Combatant | null,
    weaponName: string,
    isHeadshot: boolean
  ): void {
    if (!victim.alive) return;
    victim.alive = false;
    victim.hp = 0;

    if (killer && killer.id !== victim.id) {
      killer.kills++;
    }

    // Burst elimination effect
    this.spawnRing(victim.x, victim.y, 46, isHeadshot ? '#fbbf24' : '#ef4444');
    this.spawnSparks(victim.x, victim.y, isHeadshot ? '#fbbf24' : '#ef4444', 14);

    // Drop loot crate contents where combatant fell
    const primarySlot = victim.slots[0];
    this.map.loot.push({
      id: this.nextId++,
      x: victim.x - 14,
      y: victim.y,
      type: 'medkit',
      amount: 1,
      bobOffset: Math.random() * 6,
      picked: false,
    });
    this.map.loot.push({
      id: this.nextId++,
      x: victim.x + 14,
      y: victim.y - 8,
      type: 'shield',
      amount: 2,
      bobOffset: Math.random() * 6,
      picked: false,
    });
    if (primarySlot && primarySlot.weaponId !== 'melee') {
      this.map.loot.push({
        id: this.nextId++,
        x: victim.x,
        y: victim.y + 14,
        type: 'weapon',
        weaponId: primarySlot.weaponId as PrimaryWeaponId,
        bobOffset: Math.random() * 6,
        picked: false,
      });
    }

    // Push kill feed entry
    this.killFeed.unshift({
      id: this.nextId++,
      killer: killer ? killer.name : 'Storm',
      victim: victim.name,
      weapon: weaponName,
      isHeadshot,
      isPlayerInvolved: Boolean(killer?.isPlayer || victim.isPlayer),
      timestamp: this.matchTime,
    });
    if (this.killFeed.length > 4) this.killFeed.pop();

    if (killer?.isPlayer) {
      soundEngine.playElimination();
      this.showBanner(
        isHeadshot ? `HEADSHOT ELIMINATION — ${victim.name}` : `ELIMINATED ${victim.name}`,
        2.0
      );
    }

    if (victim.isPlayer) {
      this.killedByName = killer ? `${killer.name} (${weaponName})` : 'Safe Zone Storm';
    }

    this.emitHud();
  }

  private damageShield(shield: EnergyShield, dmg: number, hitX: number, hitY: number): void {
    shield.hp -= dmg;
    shield.hitFlash = 1;
    this.spawnSparks(hitX, hitY, '#22d3ee', 6);
    const shattered = shield.hp <= 0;
    if (this.distanceToPlayer(hitX, hitY) < 620) {
      soundEngine.playShieldHit(shattered);
    }
    if (shattered) {
      this.spawnRing(shield.cx, shield.cy, 62, '#22d3ee');
      this.spawnSparks(shield.cx, shield.cy, '#67e8f9', 16);
      this.shakeMag = Math.min(9, this.shakeMag + 2.8);
    }
  }

  private updateShields(dt: number): void {
    for (const s of this.shields) {
      s.life -= dt;
      s.deployAnim = Math.min(1, s.deployAnim + dt * 6.5);
      s.hitFlash = Math.max(0, s.hitFlash - dt * 5);
    }
    this.shields = this.shields.filter((s) => s.hp > 0 && s.life > 0);
  }

  private updateEffects(dt: number): void {
    for (const p of this.particles) {
      p.life -= dt;
      p.x += p.vx * dt;
      p.y += p.vy * dt;
      p.vx *= Math.pow(p.drag, dt * 60);
      p.vy *= Math.pow(p.drag, dt * 60);
      if (p.shape === 'ring') {
        p.size += dt * 150;
      }
      if (p.spin && p.angle !== undefined) {
        p.angle += p.spin * dt;
      }
      p.alpha = Math.max(0, p.life / p.maxLife);
    }
    this.particles = this.particles.filter((p) => p.life > 0);

    for (const fn of this.floatingNumbers) {
      fn.life -= dt;
      fn.y += fn.vy * dt;
      fn.vy *= 0.94;
    }
    this.floatingNumbers = this.floatingNumbers.filter((fn) => fn.life > 0);

    for (const w of this.reconWaves) {
      w.radius += dt * 900;
      w.alpha = Math.max(0, 1 - w.radius / w.maxRadius);
    }
    this.reconWaves = this.reconWaves.filter((w) => w.radius < w.maxRadius);

    for (const gp of this.gunPings) {
      gp.life -= dt;
    }
    this.gunPings = this.gunPings.filter((gp) => gp.life > 0);

    // Expire old kill feed lines
    this.killFeed = this.killFeed.filter((k) => this.matchTime - k.timestamp < 5.5);
  }

  private resolveObstacleCollisions(c: Combatant): void {
    // Wall rects
    for (const w of this.map.allWalls) {
      const closestX = clamp(c.x, w.x, w.x + w.w);
      const closestY = clamp(c.y, w.y, w.y + w.h);
      const dx = c.x - closestX;
      const dy = c.y - closestY;
      const distSq = dx * dx + dy * dy;
      if (distSq < c.radius * c.radius) {
        const dist = Math.sqrt(distSq);
        if (dist > 0.001) {
          const push = c.radius - dist;
          c.x += (dx / dist) * push;
          c.y += (dy / dist) * push;
        } else {
          // Inside rect fallback
          const left = Math.abs(c.x - w.x);
          const right = Math.abs(w.x + w.w - c.x);
          const top = Math.abs(c.y - w.y);
          const bottom = Math.abs(w.y + w.h - c.y);
          const m = Math.min(left, right, top, bottom);
          if (m === left) c.x = w.x - c.radius;
          else if (m === right) c.x = w.x + w.w + c.radius;
          else if (m === top) c.y = w.y - c.radius;
          else c.y = w.y + w.h + c.radius;
        }
      }
    }

    // Tree trunks
    for (const t of this.map.trees) {
      const dx = c.x - t.x;
      const dy = c.y - t.y;
      const minD = c.radius + t.trunkRadius;
      const d = Math.hypot(dx, dy);
      if (d < minD && d > 0.001) {
        c.x += (dx / d) * (minD - d);
        c.y += (dy / d) * (minD - d);
      }
    }

    // Energy Shields
    for (const shield of this.shields) {
      for (const seg of shield.segments) {
        const res = distToSegment(c.x, c.y, seg.x1, seg.y1, seg.x2, seg.y2);
        const minD = c.radius + 5;
        if (res.dist < minD && res.dist > 0.001) {
          const push = minD - res.dist;
          c.x += ((c.x - res.cx) / res.dist) * push;
          c.y += ((c.y - res.cy) / res.dist) * push;
        }
      }
    }
  }

  private checkAutoLoot(c: Combatant): void {
    const pickupRadius = 32;
    for (const item of this.map.loot) {
      if (item.picked) continue;
      if (Math.hypot(item.x - c.x, item.y - c.y) > pickupRadius) continue;

      if (item.type === 'medkit' && c.medkits < 5) {
        item.picked = true;
        c.medkits = Math.min(5, c.medkits + (item.amount || 1));
        if (c.isPlayer) {
          soundEngine.playPickup();
          this.spawnFloatingNumber(c.x, c.y - 22, '+MEDKIT', '#34d399', false);
        }
      } else if (item.type === 'shield' && c.shieldCharges < 6) {
        item.picked = true;
        c.shieldCharges = Math.min(6, c.shieldCharges + (item.amount || 2));
        if (c.isPlayer) {
          soundEngine.playPickup();
          this.spawnFloatingNumber(c.x, c.y - 22, `+${item.amount || 2} SHIELD`, '#22d3ee', false);
        }
      } else if (item.type === 'ammo') {
        const slot = c.slots[c.activeSlot === 2 ? 0 : c.activeSlot] || c.slots[0];
        if (slot) {
          item.picked = true;
          const add = item.amount || 28;
          slot.reserveAmmo = Math.min(240, slot.reserveAmmo + add);
          if (c.isPlayer) {
            soundEngine.playPickup();
            this.spawnFloatingNumber(c.x, c.y - 22, `+${add} AMMO`, '#fbbf24', false);
          }
        }
      } else if (item.type === 'armor' && item.tier) {
        const targetArmor = item.tier * 33;
        if (item.tier > c.armorTier || c.armor < targetArmor - 10) {
          item.picked = true;
          c.armorTier = Math.max(c.armorTier, item.tier) as 0 | 1 | 2 | 3;
          c.armor = Math.max(c.armor, targetArmor);
          if (c.isPlayer) {
            soundEngine.playPickup();
            this.spawnFloatingNumber(c.x, c.y - 22, `ARMOR LV.${c.armorTier}`, '#60a5fa', false);
          }
        }
      } else if (item.type === 'helmet' && item.tier && item.tier > c.helmetTier) {
        item.picked = true;
        c.helmetTier = item.tier;
        if (c.isPlayer) {
          soundEngine.playPickup();
          this.spawnFloatingNumber(c.x, c.y - 22, `HELMET LV.${c.helmetTier}`, '#93c5fd', false);
        }
      } else if (item.type === 'weapon' && item.weaponId) {
        // Auto-equip into empty Slot 2 cleanly!
        if (!c.slots[1] && c.slots[0].weaponId !== item.weaponId) {
          this.equipLootWeapon(c, item);
          if (c.isPlayer) {
            soundEngine.playPickup();
            this.spawnFloatingNumber(
              c.x,
              c.y - 22,
              `+${WEAPONS[item.weaponId].name}`,
              '#fbbf24',
              false
            );
          }
        }
      }
    }
  }

  private equipLootWeapon(c: Combatant, item: LootItem): void {
    if (!item.weaponId) return;
    item.picked = true;
    const wCfg = WEAPONS[item.weaponId];
    const newSlot = {
      weaponId: item.weaponId,
      ammoInMag: wCfg.magSize,
      reserveAmmo: wCfg.magSize * 3,
    };

    if (!c.slots[1]) {
      c.slots[1] = newSlot;
    } else {
      const targetIdx: 0 | 1 = c.activeSlot === 1 ? 1 : 0;
      const old = c.slots[targetIdx];
      c.slots[targetIdx] = newSlot;
      c.activeSlot = targetIdx;
      c.reloadTimer = 0;
      if (old && old.weaponId !== 'melee') {
        this.map.loot.push({
          id: this.nextId++,
          x: c.x + (Math.random() - 0.5) * 24,
          y: c.y + 18,
          type: 'weapon',
          weaponId: old.weaponId as PrimaryWeaponId,
          bobOffset: 0,
          picked: false,
        });
      }
    }
  }

  private findNearbyWeaponLoot(c: Combatant): LootItem | null {
    let best: LootItem | null = null;
    let bestD = 54;
    for (const item of this.map.loot) {
      if (item.picked || item.type !== 'weapon' || !item.weaponId) continue;
      const d = Math.hypot(item.x - c.x, item.y - c.y);
      if (d < bestD) {
        bestD = d;
        best = item;
      }
    }
    return best;
  }

  private hasLineOfSight(x1: number, y1: number, x2: number, y2: number): boolean {
    for (const w of this.map.allWalls) {
      if (segmentIntersectsRect(x1, y1, x2, y2, w)) return false;
    }
    return true;
  }

  private pointInAnyWall(x: number, y: number, pad = 0): boolean {
    return this.map.allWalls.some(
      (w) => x >= w.x - pad && x <= w.x + w.w + pad && y >= w.y - pad && y <= w.y + w.h + pad
    );
  }

  private updateCamera(dt: number): void {
    const isSmallScreen = Math.min(this.viewW, this.viewH) < 620;
    const combatZoom = isSmallScreen ? 0.84 : 1.04;
    const targetZoom = this.player.inPlane
      ? 0.52
      : this.player.parachuting
        ? 0.54 + (1 - this.player.altitude) * (combatZoom - 0.54)
        : combatZoom;

    this.camZoom += (targetZoom - this.camZoom) * Math.min(1, dt * 6);

    const lookAhead = this.player.inPlane || this.player.parachuting ? 0 : 48;
    const targetX = this.player.x + Math.cos(this.player.angle) * lookAhead;
    const targetY = this.player.y + Math.sin(this.player.angle) * lookAhead;

    this.camX += (targetX - this.camX) * Math.min(1, dt * 8.5);
    this.camY += (targetY - this.camY) * Math.min(1, dt * 8.5);
  }

  private checkMatchEnd(): void {
    if (this.ended) return;
    const aliveList = this.combatants.filter((c) => c.alive);
    const aliveCount = aliveList.length;

    if (!this.player.alive) {
      this.ended = true;
      const placement = aliveCount + 1;
      soundEngine.playDefeat();
      this.finishMatch(false, placement);
    } else if (aliveCount <= 1) {
      this.ended = true;
      soundEngine.playVictory();
      this.finishMatch(true, 1);
    }
  }

  private finishMatch(victory: boolean, placement: number): void {
    const rankDelta =
      (victory ? 85 : Math.max(-15, Math.round((TOTAL_COMBATANTS - placement) * 3.5))) +
      this.player.kills * 18 +
      this.player.headshots * 6;

    const summary: MatchSummary = {
      victory,
      placement,
      totalPlayers: TOTAL_COMBATANTS,
      kills: this.player.kills,
      headshots: this.player.headshots,
      damageDealt: Math.round(this.player.damageDealt),
      survivalTime: Math.round(this.matchTime),
      rankPointsDelta: rankDelta,
      characterId: this.player.characterId,
      killedBy: this.killedByName,
    };

    this.emitHud();
    setTimeout(() => {
      if (this.running) {
        this.callbacks.onMatchEnd(summary);
      }
    }, 650);
  }

  private distanceToPlayer(x: number, y: number): number {
    return Math.hypot(x - this.player.x, y - this.player.y);
  }

  private soundFalloff(x: number, y: number): number {
    return clamp(1 - this.distanceToPlayer(x, y) / 760, 0, 1);
  }

  private showBanner(msg: string, duration = 2.4): void {
    this.bannerMessage = msg;
    this.bannerTimer = duration;
  }

  private spawnParticle(
    x: number,
    y: number,
    vx: number,
    vy: number,
    size: number,
    color: string,
    maxLife: number,
    shape: Particle['shape']
  ): void {
    const maxCount = this.settings.graphicsQuality === 'high' ? 220 : 80;
    if (this.particles.length >= maxCount) return;
    this.particles.push({
      x,
      y,
      vx,
      vy,
      size,
      color,
      alpha: 1,
      life: maxLife,
      maxLife,
      drag: shape === 'shell' ? 0.9 : 0.92,
      shape,
      angle: Math.random() * Math.PI * 2,
      spin: (Math.random() - 0.5) * 14,
    });
  }

  private spawnSparks(x: number, y: number, color: string, count: number): void {
    const n = this.settings.graphicsQuality === 'high' ? count : Math.ceil(count * 0.5);
    for (let i = 0; i < n; i++) {
      const a = Math.random() * Math.PI * 2;
      const spd = 60 + Math.random() * 170;
      this.spawnParticle(
        x,
        y,
        Math.cos(a) * spd,
        Math.sin(a) * spd,
        2.5 + Math.random() * 2.5,
        color,
        0.22 + Math.random() * 0.16,
        'spark'
      );
    }
  }

  private spawnRing(x: number, y: number, startSize: number, color: string): void {
    this.particles.push({
      x,
      y,
      vx: 0,
      vy: 0,
      size: startSize * 0.35,
      color,
      alpha: 0.9,
      life: 0.32,
      maxLife: 0.32,
      drag: 1,
      shape: 'ring',
    });
  }

  private spawnFloatingNumber(
    x: number,
    y: number,
    text: string,
    color: string,
    isCrit: boolean
  ): void {
    this.floatingNumbers.push({
      x,
      y,
      vy: isCrit ? -72 : -46,
      text,
      color,
      scale: isCrit ? 1.25 : 1,
      isCrit,
      life: isCrit ? 0.95 : 0.72,
      maxLife: isCrit ? 0.95 : 0.72,
    });
  }

  private emitHud(): void {
    const p = this.player;
    const aliveCount = this.combatants.filter((c) => c.alive).length;
    const nearbyLoot =
      !p.inPlane && !p.parachuting && p.alive ? this.findNearbyWeaponLoot(p) : null;
    const nearbyWeapon: NearbyLootPrompt | null =
      nearbyLoot && nearbyLoot.weaponId
        ? {
            id: nearbyLoot.id,
            weaponId: nearbyLoot.weaponId,
            name: WEAPONS[nearbyLoot.weaponId].name,
            category: WEAPONS[nearbyLoot.weaponId].category,
          }
        : null;

    const outsideZone =
      !p.inPlane &&
      !p.parachuting &&
      Math.hypot(p.x - this.zone.currentX, p.y - this.zone.currentY) > this.zone.currentRadius;

    const charCfg = CHARACTERS[p.characterId];
    this.callbacks.onHudUpdate({
      phase: this.ended
        ? 'ended'
        : p.inPlane
          ? 'plane'
          : p.parachuting
            ? 'parachute'
            : 'combat',
      aliveCount,
      totalPlayers: TOTAL_COMBATANTS,
      kills: p.kills,
      hp: Math.max(0, Math.ceil(p.hp)),
      maxHp: p.maxHp,
      armor: Math.round(p.armor),
      armorTier: p.armorTier,
      helmetTier: p.helmetTier,
      slots: [
        { ...p.slots[0] },
        p.slots[1] ? { ...p.slots[1] } : null,
        { ...p.slots[2] },
      ],
      activeSlot: p.activeSlot,
      medkits: p.medkits,
      shieldCharges: p.shieldCharges,
      reloading: p.reloadTimer > 0,
      reloadProgress:
        p.reloadDuration > 0 ? clamp(1 - p.reloadTimer / p.reloadDuration, 0, 1) : 0,
      healing: p.healTimer > 0,
      healProgress: p.healDuration > 0 ? clamp(1 - p.healTimer / p.healDuration, 0, 1) : 0,
      skillCooldown: p.skillCooldown,
      skillMaxCooldown: charCfg.cooldown,
      skillActive: p.skillActiveTimer > 0,
      sprinting: p.sprinting || this.sprintToggled,
      outsideZone,
      zonePhase: this.zone.phase + 1,
      zoneShrinking: this.zone.shrinking,
      zoneTimer: Math.max(0, Math.ceil(this.zone.timer)),
      altitude: p.altitude,
      nearbyWeapon,
      killFeed: [...this.killFeed],
      characterId: p.characterId,
      hitmarkerType: this.hitmarkerType,
      joystickActive: this.touchMoveId !== null,
      joystickOriginX: this.joyOriginX,
      joystickOriginY: this.joyOriginY,
      joystickKnobX: this.joyKnobX,
      joystickKnobY: this.joyKnobY,
      reconEnemiesDetected: this.reconCount,
      bannerMessage: this.bannerMessage,
    });
  }

  // =========================================================================
  // RENDERING (60fps 2.5D Tactical Canvas + Live Corner Minimap)
  // =========================================================================

  private render(): void {
    const ctx = this.ctx;
    const high = this.settings.graphicsQuality === 'high';

    ctx.save();
    ctx.fillStyle = '#143344'; // Deep ocean border
    ctx.fillRect(0, 0, this.viewW, this.viewH);

    // Camera transform + shake
    const shakeX = this.shakeMag > 0.2 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    const shakeY = this.shakeMag > 0.2 ? (Math.random() - 0.5) * this.shakeMag * 2 : 0;
    ctx.translate(this.viewW / 2 + shakeX, this.viewH / 2 + shakeY);
    ctx.scale(this.camZoom, this.camZoom);
    ctx.translate(-this.camX, -this.camY);

    // 1. Island Terrain & Roads
    this.renderTerrain(ctx, high);

    // 2. Building Floors & Interiors
    this.renderBuildingFloors(ctx);

    // 3. Ground Loot Pickups
    this.renderLoot(ctx);

    // 4. Safe Zone Guide Line (when outside zone)
    this.renderZoneGuide(ctx);

    // 5. Walls, Cover, Crates & Rocks (with 2.5D extrusion)
    this.renderWalls(ctx, high);

    // 6. Deployable Gloo-Wall Energy Shields
    this.renderShields(ctx);

    // 7. Grounded Combatants
    for (const c of this.combatants) {
      if (!c.alive || c.inPlane || c.parachuting) continue;
      this.renderCombatant(ctx, c, high);
    }

    // 8. Bullets & Tracers
    this.renderBullets(ctx);

    // 9. Building Roofs (fade smoothly when player enters!)
    this.renderBuildingRoofs(ctx, high);

    // 10. Trees (Trunks + Translucent Swaying Canopies)
    this.renderTrees(ctx, high);

    // 11. Parachuting Combatants & Transport Plane
    this.renderAerialEntities(ctx);

    // 12. Particles, Recon Waves & Floating Damage Numbers
    this.renderParticlesAndText(ctx);

    // 13. Shrinking Safe Zone Barrier Overlay
    this.renderSafeZone(ctx);

    // 14. POI Labels during high-altitude plane/parachute drop
    if (this.player.inPlane || this.player.parachuting) {
      this.renderDropPoiLabels(ctx);
    }

    ctx.restore();

    // Screen-space overlays
    this.renderScreenOverlays(ctx);
    this.renderMinimap(ctx);
  }

  private renderTerrain(ctx: CanvasRenderingContext2D, high: boolean): void {
    // Ocean shoal glow
    ctx.fillStyle = '#1e4a5e';
    ctx.fillRect(92, 92, WORLD_SIZE - 184, WORLD_SIZE - 184);

    // Coastal sandy beach
    ctx.fillStyle = '#c8b488';
    ctx.fillRect(138, 138, WORLD_SIZE - 276, WORLD_SIZE - 276);

    // Main sunlit olive grassland
    ctx.fillStyle = '#4d6b44';
    ctx.fillRect(200, 200, WORLD_SIZE - 400, WORLD_SIZE - 400);

    // Subtle tactical grid & ground elevation patches
    if (high) {
      ctx.fillStyle = '#46633d';
      for (let gx = 240; gx < WORLD_SIZE - 260; gx += 320) {
        for (let gy = 240; gy < WORLD_SIZE - 260; gy += 320) {
          if (((gx + gy) / 320) % 2 === 0) {
            ctx.fillRect(gx, gy, 180, 180);
          }
        }
      }
    }

    // Tactical roads connecting POIs
    ctx.lineCap = 'round';
    for (const r of this.map.roads) {
      ctx.strokeStyle = '#626661';
      ctx.lineWidth = r.width;
      ctx.beginPath();
      ctx.moveTo(r.x1, r.y1);
      ctx.lineTo(r.x2, r.y2);
      ctx.stroke();

      ctx.strokeStyle = '#757973';
      ctx.lineWidth = r.width - 14;
      ctx.beginPath();
      ctx.moveTo(r.x1, r.y1);
      ctx.lineTo(r.x2, r.y2);
      ctx.stroke();

      // Road center dashes
      ctx.save();
      ctx.strokeStyle = 'rgba(226, 214, 174, 0.35)';
      ctx.lineWidth = 3;
      ctx.setLineDash([18, 22]);
      ctx.beginPath();
      ctx.moveTo(r.x1, r.y1);
      ctx.lineTo(r.x2, r.y2);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderBuildingFloors(ctx: CanvasRenderingContext2D): void {
    for (const b of this.map.buildings) {
      ctx.fillStyle = b.floorColor;
      ctx.fillRect(b.x + 6, b.y + 6, b.w - 12, b.h - 12);

      // Subtle concrete tile grid inside buildings
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.14)';
      ctx.lineWidth = 1;
      for (let tx = b.x + 36; tx < b.x + b.w - 10; tx += 36) {
        ctx.beginPath();
        ctx.moveTo(tx, b.y + 10);
        ctx.lineTo(tx, b.y + b.h - 10);
        ctx.stroke();
      }
    }
  }

  private renderLoot(ctx: CanvasRenderingContext2D): void {
    const t = this.matchTime * 3.4;
    for (const item of this.map.loot) {
      if (item.picked) continue;
      if (
        Math.abs(item.x - this.camX) > this.viewW / this.camZoom + 80 ||
        Math.abs(item.y - this.camY) > this.viewH / this.camZoom + 80
      ) {
        continue;
      }

      const pulse = 0.72 + Math.sin(t + item.bobOffset) * 0.28;
      let color = '#fbbf24';
      let label = '';

      if (item.type === 'weapon' && item.weaponId) {
        color = WEAPONS[item.weaponId].color;
        label = item.weaponId.toUpperCase();
      } else if (item.type === 'medkit') {
        color = '#10b981';
        label = '+';
      } else if (item.type === 'shield') {
        color = '#22d3ee';
        label = 'SH';
      } else if (item.type === 'armor') {
        color = '#3b82f6';
        label = `A${item.tier || 1}`;
      } else if (item.type === 'helmet') {
        color = '#60a5fa';
        label = `H${item.tier || 1}`;
      } else {
        color = '#f59e0b';
        label = 'AM';
      }

      ctx.save();
      ctx.translate(item.x, item.y);

      // Subtle ground ring glow
      ctx.strokeStyle = color;
      ctx.globalAlpha = 0.45 * pulse;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, 15 + pulse * 3, 0, Math.PI * 2);
      ctx.stroke();

      // Solid crate / badge plate
      ctx.globalAlpha = 0.94;
      ctx.fillStyle = '#151d26';
      ctx.beginPath();
      ctx.roundRect(-13, -10, 26, 20, 5);
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = 1.8;
      ctx.stroke();

      ctx.fillStyle = color;
      ctx.font = '700 9px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.textBaseline = 'middle';
      ctx.fillText(label, 0, 0.5);

      ctx.restore();
    }
  }

  private renderWalls(ctx: CanvasRenderingContext2D, high: boolean): void {
    for (const w of this.map.allWalls) {
      if (
        w.x + w.w < this.camX - this.viewW / this.camZoom ||
        w.x > this.camX + this.viewW / this.camZoom ||
        w.y + w.h < this.camY - this.viewH / this.camZoom ||
        w.y > this.camY + this.viewH / this.camZoom
      ) {
        continue;
      }

      // Drop shadow for 2.5D depth
      if (high) {
        ctx.fillStyle = 'rgba(10, 16, 22, 0.34)';
        ctx.fillRect(w.x + 6, w.y + 8, w.w, w.h);
      }

      // Wall base
      ctx.fillStyle = w.color;
      ctx.fillRect(w.x, w.y, w.w, w.h);

      // Top highlight lip (2.5D bevel)
      ctx.fillStyle = 'rgba(255, 255, 255, 0.14)';
      ctx.fillRect(w.x, w.y, w.w, Math.min(4, w.h));

      if (w.kind === 'crate') {
        ctx.strokeStyle = 'rgba(15, 23, 42, 0.45)';
        ctx.lineWidth = 2;
        ctx.strokeRect(w.x + 3, w.y + 3, w.w - 6, w.h - 6);
      }
    }
  }

  private renderShields(ctx: CanvasRenderingContext2D): void {
    for (const s of this.shields) {
      const hpRatio = clamp(s.hp / s.maxHp, 0, 1);
      const scale = s.deployAnim;
      ctx.save();

      // Energy aura
      ctx.lineCap = 'round';
      ctx.lineJoin = 'round';
      ctx.strokeStyle =
        s.hitFlash > 0.2
          ? 'rgba(255, 255, 255, 0.95)'
          : `rgba(34, 211, 238, ${0.32 + hpRatio * 0.22})`;
      ctx.lineWidth = 18 * scale;
      ctx.beginPath();
      s.segments.forEach((seg, idx) => {
        if (idx === 0) ctx.moveTo(seg.x1, seg.y1);
        ctx.lineTo(seg.x2, seg.y2);
      });
      ctx.stroke();

      // Crisp inner energy core wall
      ctx.strokeStyle =
        s.hitFlash > 0.2
          ? '#ffffff'
          : hpRatio < 0.35
            ? '#f87171'
            : '#67e8f9';
      ctx.lineWidth = 7 * scale;
      ctx.stroke();

      // Structural anchors at vertices
      ctx.fillStyle = '#0e2938';
      for (const seg of s.segments) {
        ctx.beginPath();
        ctx.arc(seg.x1, seg.y1, 4.5, 0, Math.PI * 2);
        ctx.fill();
      }
      const last = s.segments[s.segments.length - 1];
      ctx.beginPath();
      ctx.arc(last.x2, last.y2, 4.5, 0, Math.PI * 2);
      ctx.fill();

      // Mini durability bar when damaged
      if (hpRatio < 0.99) {
        ctx.fillStyle = 'rgba(14, 19, 24, 0.78)';
        ctx.fillRect(s.cx - 22, s.cy - 26, 44, 5);
        ctx.fillStyle = hpRatio < 0.35 ? '#f87171' : '#22d3ee';
        ctx.fillRect(s.cx - 21, s.cy - 25, 42 * hpRatio, 3);
      }

      ctx.restore();
    }
  }

  private renderCombatant(ctx: CanvasRenderingContext2D, c: Combatant, high: boolean): void {
    const charCfg = CHARACTERS[c.characterId];
    const weapon = this.getActiveWeapon(c);

    ctx.save();
    ctx.translate(c.x, c.y);

    // Recon Scan highlight bracket for enemy bots
    if (!c.isPlayer && c.revealedTimer > 0) {
      ctx.save();
      ctx.strokeStyle = '#ef4444';
      ctx.lineWidth = 2.2;
      const r = c.radius + 9 + Math.sin(this.matchTime * 10) * 2;
      ctx.beginPath();
      ctx.arc(0, 0, r, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Ground shadow
    if (high) {
      ctx.fillStyle = 'rgba(10, 15, 20, 0.35)';
      ctx.beginPath();
      ctx.ellipse(3, 7, c.radius * 0.95, c.radius * 0.72, 0, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player subtle footing ring + sniper aim laser
    if (c.isPlayer) {
      ctx.strokeStyle = charCfg.accentColor;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = 2;
      ctx.beginPath();
      ctx.arc(0, 0, c.radius + 5, 0, Math.PI * 2);
      ctx.stroke();
      ctx.globalAlpha = 1;

      if (weapon.id === 'sniper' || weapon.id === 'ar') {
        ctx.strokeStyle =
          weapon.id === 'sniper' ? 'rgba(56, 189, 248, 0.38)' : 'rgba(251, 191, 36, 0.16)';
        ctx.lineWidth = weapon.id === 'sniper' ? 1.6 : 1;
        ctx.beginPath();
        ctx.moveTo(Math.cos(c.angle) * 24, Math.sin(c.angle) * 24);
        ctx.lineTo(
          Math.cos(c.angle) * Math.min(weapon.range * 0.65, 360),
          Math.sin(c.angle) * Math.min(weapon.range * 0.65, 360)
        );
        ctx.stroke();
      }
    }

    ctx.rotate(c.angle);

    // Shoulders / Vest
    ctx.fillStyle = c.hitFlash > 0.2 ? '#ffffff' : charCfg.bodyColor;
    ctx.beginPath();
    ctx.roundRect(-13, -15, 24, 30, 9);
    ctx.fill();
    ctx.strokeStyle = '#111827';
    ctx.lineWidth = 2;
    ctx.stroke();

    // Armor vest trim
    if (c.armor > 0) {
      ctx.fillStyle = c.armorTier >= 3 ? '#fbbf24' : c.armorTier === 2 ? '#60a5fa' : '#94a3b8';
      ctx.fillRect(-7, -11, 12, 22);
    }

    // Weapon or Melee Blade
    if (weapon.id === 'melee') {
      const swingOffset = c.meleeSwingTimer > 0 ? (0.22 - c.meleeSwingTimer) * 9 - 1 : 0;
      ctx.save();
      ctx.rotate(swingOffset);
      ctx.fillStyle = '#e2e8f0';
      ctx.beginPath();
      ctx.moveTo(10, 6);
      ctx.lineTo(34, 2);
      ctx.lineTo(30, 10);
      ctx.closePath();
      ctx.fill();
      if (c.meleeSwingTimer > 0) {
        ctx.strokeStyle = 'rgba(248, 250, 252, 0.7)';
        ctx.lineWidth = 4;
        ctx.beginPath();
        ctx.arc(4, 0, 44, -0.9, 0.9);
        ctx.stroke();
      }
      ctx.restore();
    } else {
      ctx.fillStyle = '#1e293b';
      ctx.fillRect(6, 3, weapon.barrelLength, 6);
      ctx.fillStyle = weapon.color;
      ctx.fillRect(10, 4, Math.min(12, weapon.barrelLength * 0.45), 4);

      // Muzzle flash
      if (c.muzzleFlash > 0.1) {
        ctx.fillStyle = '#fef08a';
        ctx.beginPath();
        ctx.ellipse(
          8 + weapon.barrelLength + 6,
          6,
          10 * c.muzzleFlash,
          5 * c.muzzleFlash,
          0,
          0,
          Math.PI * 2
        );
        ctx.fill();
      }
    }

    // Helmet / Head
    ctx.fillStyle = c.hitFlash > 0.2 ? '#fef08a' : charCfg.helmetColor;
    ctx.beginPath();
    ctx.arc(0, 0, 10.5, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.8;
    ctx.stroke();

    // Visor accent strip
    ctx.fillStyle = c.isPlayer ? charCfg.accentColor : '#ef4444';
    ctx.fillRect(4, -5.5, 5, 11);

    ctx.restore();

    // Enemy floating health bar + name when wounded or scanned
    if (!c.isPlayer && (c.hp < c.maxHp || c.revealedTimer > 0 || this.distanceToPlayer(c.x, c.y) < 360)) {
      const bw = 36;
      const bx = c.x - bw / 2;
      const by = c.y - c.radius - 14;
      ctx.fillStyle = 'rgba(14, 19, 24, 0.78)';
      ctx.fillRect(bx, by, bw, 5);
      ctx.fillStyle = '#ef4444';
      ctx.fillRect(bx + 1, by + 1, (bw - 2) * clamp(c.hp / c.maxHp, 0, 1), 3);

      ctx.fillStyle = 'rgba(241, 245, 249, 0.85)';
      ctx.font = '600 9px "DM Sans", sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText(c.name, c.x, by - 4);
    }

    // Active heal progress arc around player
    if (c.healTimer > 0 && c.healDuration > 0) {
      const prog = 1 - c.healTimer / c.healDuration;
      ctx.strokeStyle = '#10b981';
      ctx.lineWidth = 3.5;
      ctx.beginPath();
      ctx.arc(c.x, c.y, c.radius + 9, -Math.PI / 2, -Math.PI / 2 + prog * Math.PI * 2);
      ctx.stroke();
    }
  }

  private renderBullets(ctx: CanvasRenderingContext2D): void {
    ctx.lineCap = 'round';
    for (const b of this.bullets) {
      const trailLen = b.weaponId === 'sniper' ? 38 : 22;
      const spd = Math.hypot(b.vx, b.vy) || 1;
      const tx = b.x - (b.vx / spd) * trailLen;
      const ty = b.y - (b.vy / spd) * trailLen;

      ctx.strokeStyle = b.color;
      ctx.globalAlpha = 0.45;
      ctx.lineWidth = b.weaponId === 'sniper' ? 4 : 2.8;
      ctx.beginPath();
      ctx.moveTo(tx, ty);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();

      ctx.globalAlpha = 1;
      ctx.strokeStyle = '#fffbeb';
      ctx.lineWidth = b.weaponId === 'sniper' ? 2.2 : 1.6;
      ctx.beginPath();
      ctx.moveTo((tx + b.x) / 2, (ty + b.y) / 2);
      ctx.lineTo(b.x, b.y);
      ctx.stroke();
    }
    ctx.globalAlpha = 1;
  }

  private renderBuildingRoofs(ctx: CanvasRenderingContext2D, high: boolean): void {
    for (const b of this.map.buildings) {
      if (b.roofAlpha < 0.05) continue;
      ctx.save();
      ctx.globalAlpha = b.roofAlpha;

      if (high) {
        ctx.fillStyle = 'rgba(10, 15, 22, 0.25)';
        ctx.fillRect(b.x + 8, b.y + 10, b.w, b.h);
      }

      ctx.fillStyle = b.roofColor;
      ctx.fillRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);

      // Corrugated roof ridge line
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.16)';
      ctx.lineWidth = 3;
      ctx.beginPath();
      if (b.w >= b.h) {
        ctx.moveTo(b.x + 8, b.y + b.h / 2);
        ctx.lineTo(b.x + b.w - 8, b.y + b.h / 2);
      } else {
        ctx.moveTo(b.x + b.w / 2, b.y + 8);
        ctx.lineTo(b.x + b.w / 2, b.y + b.h - 8);
      }
      ctx.stroke();

      // Subtle roof frame
      ctx.strokeStyle = 'rgba(15, 23, 42, 0.42)';
      ctx.lineWidth = 2;
      ctx.strokeRect(b.x - 4, b.y - 4, b.w + 8, b.h + 8);
      ctx.restore();
    }
  }

  private renderTrees(ctx: CanvasRenderingContext2D, high: boolean): void {
    const sway = high ? Math.sin(this.matchTime * 1.8) * 2.2 : 0;
    for (const t of this.map.trees) {
      if (
        Math.abs(t.x - this.camX) > this.viewW / this.camZoom + 90 ||
        Math.abs(t.y - this.camY) > this.viewH / this.camZoom + 90
      ) {
        continue;
      }

      // Trunk
      ctx.fillStyle = '#5c432c';
      ctx.beginPath();
      ctx.arc(t.x, t.y, t.trunkRadius, 0, Math.PI * 2);
      ctx.fill();

      // Fade canopy if player is beneath it
      const distPlayer = Math.hypot(this.player.x - t.x, this.player.y - t.y);
      const canopyAlpha = distPlayer < t.canopyRadius + 16 && !this.player.parachuting ? 0.42 : 0.9;

      ctx.save();
      ctx.globalAlpha = canopyAlpha;
      if (high) {
        ctx.fillStyle = 'rgba(12, 22, 16, 0.25)';
        ctx.beginPath();
        ctx.arc(t.x + 8, t.y + 10, t.canopyRadius, 0, Math.PI * 2);
        ctx.fill();
      }

      ctx.fillStyle = t.kind === 'palm' ? '#3d6e44' : '#2a4d30';
      ctx.beginPath();
      ctx.arc(t.x + sway, t.y, t.canopyRadius, 0, Math.PI * 2);
      ctx.fill();

      ctx.fillStyle = t.kind === 'palm' ? '#4d8252' : '#37613d';
      ctx.beginPath();
      ctx.arc(t.x - 4 + sway * 1.2, t.y - 4, t.canopyRadius * 0.68, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
  }

  private renderAerialEntities(ctx: CanvasRenderingContext2D): void {
    // Parachuting combatants
    for (const c of this.combatants) {
      if (!c.alive || !c.parachuting) continue;
      const scale = 1 + c.altitude * 0.9;

      // Ground shadow
      ctx.fillStyle = 'rgba(10, 15, 20, 0.28)';
      ctx.beginPath();
      ctx.ellipse(
        c.x + c.altitude * 44,
        c.y + c.altitude * 52,
        16,
        10,
        0,
        0,
        Math.PI * 2
      );
      ctx.fill();

      // Parachute canopy
      ctx.save();
      ctx.translate(c.x, c.y);
      ctx.scale(scale, scale);
      ctx.fillStyle = c.isPlayer ? '#f59e0b' : '#cbd5e1';
      ctx.beginPath();
      ctx.ellipse(0, -14, 24, 13, 0, 0, Math.PI * 2);
      ctx.fill();
      ctx.strokeStyle = '#0f172a';
      ctx.lineWidth = 2;
      ctx.stroke();

      // Straps + diver
      ctx.strokeStyle = 'rgba(255,255,255,0.6)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.moveTo(-14, -8);
      ctx.lineTo(0, 6);
      ctx.lineTo(14, -8);
      ctx.stroke();

      ctx.fillStyle = CHARACTERS[c.characterId].bodyColor;
      ctx.beginPath();
      ctx.arc(0, 6, 9, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }

    // Transport Plane
    if (this.planeProgress < 1.12) {
      ctx.save();
      ctx.translate(this.planeX, this.planeY);
      ctx.rotate(this.planeAngle);

      // Shadow
      ctx.fillStyle = 'rgba(10, 15, 22, 0.24)';
      ctx.beginPath();
      ctx.ellipse(55, 70, 56, 20, 0, 0, Math.PI * 2);
      ctx.fill();

      // Wings
      ctx.fillStyle = '#334155';
      ctx.beginPath();
      ctx.moveTo(14, 0);
      ctx.lineTo(-18, -76);
      ctx.lineTo(-34, -72);
      ctx.lineTo(-14, 0);
      ctx.lineTo(-34, 72);
      ctx.lineTo(-18, 76);
      ctx.closePath();
      ctx.fill();

      // Fuselage
      ctx.fillStyle = '#475569';
      ctx.beginPath();
      ctx.roundRect(-62, -14, 126, 28, 12);
      ctx.fill();
      ctx.fillStyle = '#f59e0b';
      ctx.fillRect(14, -12, 14, 24);

      ctx.restore();
    }
  }

  private renderParticlesAndText(ctx: CanvasRenderingContext2D): void {
    // Recon Scan waves
    for (const w of this.reconWaves) {
      ctx.save();
      ctx.strokeStyle = `rgba(56, 189, 248, ${w.alpha * 0.85})`;
      ctx.lineWidth = 4;
      ctx.beginPath();
      ctx.arc(w.x, w.y, w.radius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Particles
    for (const p of this.particles) {
      ctx.save();
      ctx.globalAlpha = p.alpha;
      if (p.shape === 'ring') {
        ctx.strokeStyle = p.color;
        ctx.lineWidth = 3;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.stroke();
      } else if (p.shape === 'shell') {
        ctx.translate(p.x, p.y);
        ctx.rotate(p.angle || 0);
        ctx.fillStyle = p.color;
        ctx.fillRect(-3, -1.5, 6, 3);
      } else {
        ctx.fillStyle = p.color;
        ctx.beginPath();
        ctx.arc(p.x, p.y, p.size, 0, Math.PI * 2);
        ctx.fill();
      }
      ctx.restore();
    }

    // Floating Damage / Headshot Numbers
    for (const fn of this.floatingNumbers) {
      ctx.save();
      ctx.globalAlpha = clamp(fn.life / fn.maxLife, 0, 1);
      ctx.font = fn.isCrit
        ? '800 18px "Barlow Condensed", sans-serif'
        : '700 14px "JetBrains Mono", monospace';
      ctx.textAlign = 'center';
      ctx.lineWidth = 3;
      ctx.strokeStyle = 'rgba(10, 14, 20, 0.85)';
      ctx.strokeText(fn.text, fn.x, fn.y);
      ctx.fillStyle = fn.color;
      ctx.fillText(fn.text, fn.x, fn.y);
      ctx.restore();
    }
  }

  private renderZoneGuide(ctx: CanvasRenderingContext2D): void {
    if (this.player.inPlane || !this.player.alive) return;
    const dist = Math.hypot(
      this.player.x - this.zone.nextX,
      this.player.y - this.zone.nextY
    );
    if (dist > this.zone.nextRadius) {
      ctx.save();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.35)';
      ctx.lineWidth = 2.5;
      ctx.setLineDash([12, 12]);
      ctx.beginPath();
      ctx.moveTo(this.player.x, this.player.y);
      ctx.lineTo(this.zone.nextX, this.zone.nextY);
      ctx.stroke();
      ctx.restore();
    }
  }

  private renderSafeZone(ctx: CanvasRenderingContext2D): void {
    const z = this.zone;

    // Next safe zone white dashed circle
    if (z.nextRadius > 0) {
      ctx.save();
      ctx.strokeStyle = 'rgba(248, 250, 252, 0.65)';
      ctx.lineWidth = 3;
      ctx.setLineDash([14, 10]);
      ctx.beginPath();
      ctx.arc(z.nextX, z.nextY, z.nextRadius, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }

    // Storm shaded outer region using evenodd fill
    ctx.save();
    ctx.fillStyle = z.shrinking ? 'rgba(220, 38, 38, 0.2)' : 'rgba(56, 189, 248, 0.16)';
    ctx.beginPath();
    ctx.rect(-1200, -1200, WORLD_SIZE + 2400, WORLD_SIZE + 2400);
    ctx.arc(z.currentX, z.currentY, Math.max(1, z.currentRadius), 0, Math.PI * 2, true);
    ctx.fill('evenodd');

    // Pulsing storm wall ring
    ctx.strokeStyle = z.shrinking ? '#ef4444' : '#38bdf8';
    ctx.lineWidth = 6;
    ctx.beginPath();
    ctx.arc(z.currentX, z.currentY, Math.max(1, z.currentRadius), 0, Math.PI * 2);
    ctx.stroke();
    ctx.restore();
  }

  private renderDropPoiLabels(ctx: CanvasRenderingContext2D): void {
    ctx.save();
    ctx.font = '700 22px "Barlow Condensed", sans-serif';
    ctx.textAlign = 'center';
    for (const poi of this.map.pois) {
      ctx.lineWidth = 4;
      ctx.strokeStyle = 'rgba(14, 19, 24, 0.85)';
      ctx.strokeText(poi.name.toUpperCase(), poi.x, poi.y);
      ctx.fillStyle = '#f8fafc';
      ctx.fillText(poi.name.toUpperCase(), poi.x, poi.y);
    }
    ctx.restore();
  }

  private renderScreenOverlays(ctx: CanvasRenderingContext2D): void {
    // Red damage vignette
    if (this.playerDamageVignette > 0.02) {
      const grad = ctx.createRadialGradient(
        this.viewW / 2,
        this.viewH / 2,
        Math.min(this.viewW, this.viewH) * 0.25,
        this.viewW / 2,
        this.viewH / 2,
        Math.max(this.viewW, this.viewH) * 0.65
      );
      grad.addColorStop(0, 'rgba(220, 38, 38, 0)');
      grad.addColorStop(1, `rgba(220, 38, 38, ${this.playerDamageVignette * 0.55})`);
      ctx.fillStyle = grad;
      ctx.fillRect(0, 0, this.viewW, this.viewH);
    }

    // Desktop crisp tactical crosshair & hitmarker
    if (this.usingMouse && !this.player.inPlane && !this.player.parachuting && this.player.alive) {
      const cx = this.mouseScreenX;
      const cy = this.mouseScreenY;
      const spreadPx = 8 + this.player.recoilBloom * 90;

      ctx.save();
      ctx.strokeStyle =
        this.hitmarkerType === 'crit'
          ? '#fbbf24'
          : this.hitmarkerType === 'kill'
            ? '#ef4444'
            : 'rgba(248, 250, 252, 0.9)';
      ctx.lineWidth = 2;

      const tick = 7;
      ctx.beginPath();
      ctx.moveTo(cx - spreadPx - tick, cy);
      ctx.lineTo(cx - spreadPx, cy);
      ctx.moveTo(cx + spreadPx, cy);
      ctx.lineTo(cx + spreadPx + tick, cy);
      ctx.moveTo(cx, cy - spreadPx - tick);
      ctx.lineTo(cx, cy - spreadPx);
      ctx.moveTo(cx, cy + spreadPx);
      ctx.lineTo(cx, cy + spreadPx + tick);
      ctx.stroke();

      // Center dot
      ctx.fillStyle = '#fbbf24';
      ctx.beginPath();
      ctx.arc(cx, cy, 2, 0, Math.PI * 2);
      ctx.fill();

      // Hitmarker X
      if (this.hitmarkerType !== 'none') {
        ctx.strokeStyle =
          this.hitmarkerType === 'kill'
            ? '#ef4444'
            : this.hitmarkerType === 'crit'
              ? '#fbbf24'
              : '#ffffff';
        ctx.lineWidth = this.hitmarkerType === 'body' ? 2 : 3;
        const m = this.hitmarkerType === 'body' ? 8 : 12;
        ctx.beginPath();
        ctx.moveTo(cx - m, cy - m);
        ctx.lineTo(cx - 4, cy - 4);
        ctx.moveTo(cx + m, cy - m);
        ctx.lineTo(cx + 4, cy - 4);
        ctx.moveTo(cx - m, cy + m);
        ctx.lineTo(cx - 4, cy + 4);
        ctx.moveTo(cx + m, cy + m);
        ctx.lineTo(cx + 4, cy + 4);
        ctx.stroke();
      }

      ctx.restore();
    }
  }

  private renderMinimap(ctx: CanvasRenderingContext2D): void {
    const isSmall = Math.min(this.viewW, this.viewH) < 620;
    const size = isSmall ? 108 : 138;
    const padX = isSmall ? 12 : 18;
    const padY = isSmall ? 12 : 18;
    const scale = size / WORLD_SIZE;

    ctx.save();
    ctx.translate(padX, padY);

    // Frame background
    ctx.fillStyle = '#0e1720';
    ctx.beginPath();
    ctx.roundRect(0, 0, size, size, 10);
    ctx.fill();

    ctx.save();
    ctx.beginPath();
    ctx.roundRect(1, 1, size - 2, size - 2, 9);
    ctx.clip();

    // Island land & sand
    ctx.fillStyle = '#193b4f';
    ctx.fillRect(0, 0, size, size);
    ctx.fillStyle = '#bfa97e';
    ctx.fillRect(138 * scale, 138 * scale, (WORLD_SIZE - 276) * scale, (WORLD_SIZE - 276) * scale);
    ctx.fillStyle = '#425e3b';
    ctx.fillRect(200 * scale, 200 * scale, (WORLD_SIZE - 400) * scale, (WORLD_SIZE - 400) * scale);

    // Buildings
    ctx.fillStyle = '#9ca3af';
    for (const b of this.map.buildings) {
      ctx.fillRect(b.x * scale, b.y * scale, Math.max(2, b.w * scale), Math.max(2, b.h * scale));
    }

    // Safe Zone circles
    if (this.zone.nextRadius > 0) {
      ctx.strokeStyle = 'rgba(255, 255, 255, 0.8)';
      ctx.lineWidth = 1.2;
      ctx.beginPath();
      ctx.arc(
        this.zone.nextX * scale,
        this.zone.nextY * scale,
        this.zone.nextRadius * scale,
        0,
        Math.PI * 2
      );
      ctx.stroke();
    }

    ctx.strokeStyle = this.zone.shrinking ? '#ef4444' : '#38bdf8';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.arc(
      this.zone.currentX * scale,
      this.zone.currentY * scale,
      Math.max(1, this.zone.currentRadius * scale),
      0,
      Math.PI * 2
    );
    ctx.stroke();

    // Gunshot pings
    for (const gp of this.gunPings) {
      ctx.fillStyle = `rgba(251, 146, 60, ${clamp(gp.life / 0.75, 0, 1)})`;
      ctx.beginPath();
      ctx.arc(gp.x * scale, gp.y * scale, 3, 0, Math.PI * 2);
      ctx.fill();
    }

    // Recon-revealed enemies
    for (const c of this.combatants) {
      if (c.isPlayer || !c.alive || c.revealedTimer <= 0) continue;
      ctx.fillStyle = '#ef4444';
      ctx.beginPath();
      ctx.arc(c.x * scale, c.y * scale, 3.5, 0, Math.PI * 2);
      ctx.fill();
    }

    // Player marker & heading cone
    const px = this.player.x * scale;
    const py = this.player.y * scale;
    ctx.fillStyle = 'rgba(245, 158, 11, 0.35)';
    ctx.beginPath();
    ctx.moveTo(px, py);
    ctx.arc(px, py, 14, this.player.angle - 0.45, this.player.angle + 0.45);
    ctx.closePath();
    ctx.fill();

    ctx.fillStyle = '#fbbf24';
    ctx.beginPath();
    ctx.arc(px, py, 3.6, 0, Math.PI * 2);
    ctx.fill();
    ctx.strokeStyle = '#0f172a';
    ctx.lineWidth = 1.2;
    ctx.stroke();

    ctx.restore();

    // Crisp outer border
    ctx.strokeStyle = 'rgba(148, 163, 184, 0.35)';
    ctx.lineWidth = 1.5;
    ctx.beginPath();
    ctx.roundRect(0, 0, size, size, 10);
    ctx.stroke();

    ctx.restore();
  }
}
