import { PRIMARY_WEAPONS, WORLD_SIZE } from './config';
import { Building, LootItem, MapPOI, PrimaryWeaponId, TreeObj, WallRect } from './types';

export interface ArenaMap {
  size: number;
  buildings: Building[];
  obstacles: WallRect[]; // standalone cover walls, crates, rocks
  allWalls: WallRect[]; // flattened walls for fast physics
  trees: TreeObj[];
  pois: MapPOI[];
  roads: Array<{ x1: number; y1: number; x2: number; y2: number; width: number }>;
  loot: LootItem[];
}

function makeRng(seed: number) {
  let s = seed >>> 0;
  return () => {
    s = (s * 1664525 + 1013904223) >>> 0;
    return s / 4294967296;
  };
}

function buildHollowBuilding(
  id: number,
  x: number,
  y: number,
  w: number,
  h: number,
  roofColor: string,
  floorColor: string,
  doors: Array<'top' | 'bottom' | 'left' | 'right'>,
  name?: string
): Building {
  const t = 14; // wall thickness
  const doorWidth = 66;
  const walls: WallRect[] = [];
  const wallColor = '#535c66';

  const addHorizontalWall = (wy: number, hasDoor: boolean) => {
    if (!hasDoor || w < doorWidth + 44) {
      walls.push({ x, y: wy, w, h: t, kind: 'building_wall', color: wallColor, height: 18 });
      return;
    }
    const seg = (w - doorWidth) / 2;
    walls.push({ x, y: wy, w: seg, h: t, kind: 'building_wall', color: wallColor, height: 18 });
    walls.push({
      x: x + seg + doorWidth,
      y: wy,
      w: seg,
      h: t,
      kind: 'building_wall',
      color: wallColor,
      height: 18,
    });
  };

  const addVerticalWall = (wx: number, hasDoor: boolean) => {
    if (!hasDoor || h < doorWidth + 44) {
      walls.push({
        x: wx,
        y: y + t,
        w: t,
        h: h - t * 2,
        kind: 'building_wall',
        color: wallColor,
        height: 18,
      });
      return;
    }
    const innerH = h - t * 2;
    const seg = (innerH - doorWidth) / 2;
    walls.push({
      x: wx,
      y: y + t,
      w: t,
      h: seg,
      kind: 'building_wall',
      color: wallColor,
      height: 18,
    });
    walls.push({
      x: wx,
      y: y + t + seg + doorWidth,
      w: t,
      h: seg,
      kind: 'building_wall',
      color: wallColor,
      height: 18,
    });
  };

  addHorizontalWall(y, doors.includes('top'));
  addHorizontalWall(y + h - t, doors.includes('bottom'));
  addVerticalWall(x, doors.includes('left'));
  addVerticalWall(x + w - t, doors.includes('right'));

  return {
    id,
    x,
    y,
    w,
    h,
    roofColor,
    floorColor,
    name,
    walls,
    roofAlpha: 1,
  };
}

function rectsOverlap(
  ax: number,
  ay: number,
  aw: number,
  ah: number,
  bx: number,
  by: number,
  bw: number,
  bh: number,
  pad = 0
): boolean {
  return (
    ax - pad < bx + bw &&
    ax + aw + pad > bx &&
    ay - pad < by + bh &&
    ay + ah + pad > by
  );
}

export function generateArenaMap(seed = Date.now()): ArenaMap {
  const rng = makeRng(seed);
  const buildings: Building[] = [];
  const obstacles: WallRect[] = [];
  const trees: TreeObj[] = [];
  const loot: LootItem[] = [];

  let bId = 1;
  let lootId = 1;

  const pois: MapPOI[] = [
    { name: 'Harbor Watch', x: 560, y: 540 },
    { name: 'Terracotta Yard', x: 1880, y: 560 },
    { name: 'Command Bunker', x: 1250, y: 1230 },
    { name: 'Timber Ridge', x: 580, y: 1860 },
    { name: 'Solar Relay', x: 1880, y: 1820 },
    { name: 'Sandbar Outpost', x: 1250, y: 430 },
  ];

  const roads = [
    { x1: 560, y1: 540, x2: 1250, y2: 1230, width: 64 },
    { x1: 1880, y1: 560, x2: 1250, y2: 1230, width: 64 },
    { x1: 580, y1: 1860, x2: 1250, y2: 1230, width: 64 },
    { x1: 1880, y1: 1820, x2: 1250, y2: 1230, width: 64 },
    { x1: 560, y1: 540, x2: 1250, y2: 430, width: 52 },
    { x1: 1250, y1: 430, x2: 1880, y2: 560, width: 52 },
    { x1: 580, y1: 1860, x2: 1880, y2: 1820, width: 52 },
  ];

  // Curated tactical compound layouts across the island
  const blueprints: Array<{
    x: number;
    y: number;
    w: number;
    h: number;
    roof: string;
    doors: Array<'top' | 'bottom' | 'left' | 'right'>;
    name?: string;
  }> = [
    // Center: Command Bunker (2 paired buildings)
    { x: 1110, y: 1090, w: 260, h: 170, roof: '#7c4536', doors: ['bottom', 'right', 'left'], name: 'Command' },
    { x: 1210, y: 1320, w: 210, h: 150, roof: '#4e5b68', doors: ['top', 'left'] },
    // NW: Harbor Watch
    { x: 420, y: 420, w: 220, h: 150, roof: '#8f4734', doors: ['bottom', 'right'] },
    { x: 670, y: 500, w: 165, h: 150, roof: '#465463', doors: ['left', 'bottom'] },
    // North: Sandbar Outpost
    { x: 1140, y: 310, w: 220, h: 145, roof: '#9a5239', doors: ['bottom', 'left', 'right'] },
    // NE: Terracotta Yard
    { x: 1740, y: 420, w: 230, h: 155, roof: '#9d4a35', doors: ['bottom', 'left'] },
    { x: 1840, y: 630, w: 185, h: 145, roof: '#576470', doors: ['top', 'left'] },
    // SW: Timber Ridge
    { x: 430, y: 1750, w: 230, h: 155, roof: '#7c4c34', doors: ['top', 'right'] },
    { x: 690, y: 1860, w: 170, h: 145, roof: '#505e6a', doors: ['top', 'left'] },
    // SE: Solar Relay
    { x: 1740, y: 1700, w: 240, h: 160, roof: '#3d5467', doors: ['top', 'left', 'bottom'] },
    { x: 1810, y: 1920, w: 175, h: 135, roof: '#8d4834', doors: ['top', 'left'] },
    // Mid flank cabins
    { x: 520, y: 1120, w: 175, h: 140, roof: '#855037', doors: ['right', 'bottom'] },
    { x: 1790, y: 1150, w: 175, h: 145, roof: '#525f6d', doors: ['left', 'top'] },
    { x: 1150, y: 1860, w: 210, h: 145, roof: '#8f4c36', doors: ['top', 'left', 'right'] },
  ];

  for (const bp of blueprints) {
    buildings.push(
      buildHollowBuilding(
        bId++,
        bp.x,
        bp.y,
        bp.w,
        bp.h,
        bp.roof,
        '#7e858c',
        bp.doors,
        bp.name
      )
    );
  }

  const overlapsBuilding = (x: number, y: number, w: number, h: number, pad = 28) =>
    buildings.some((b) => rectsOverlap(x, y, w, h, b.x, b.y, b.w, b.h, pad));

  const overlapsObstacle = (x: number, y: number, w: number, h: number, pad = 20) =>
    obstacles.some((o) => rectsOverlap(x, y, w, h, o.x, o.y, o.w, o.h, pad));

  // Add tactical shipping crates and concrete cover walls around compounds & open lanes
  for (let i = 0; i < 62; i++) {
    const isCrate = rng() < 0.45;
    const isRock = !isCrate && rng() < 0.35;
    const horizontal = rng() < 0.5;
    const w = isCrate ? (horizontal ? 72 : 34) : isRock ? 46 : horizontal ? 92 : 18;
    const h = isCrate ? (horizontal ? 34 : 72) : isRock ? 42 : horizontal ? 18 : 92;
    const x = 250 + rng() * (WORLD_SIZE - 500 - w);
    const y = 250 + rng() * (WORLD_SIZE - 500 - h);

    if (overlapsBuilding(x, y, w, h, 44) || overlapsObstacle(x, y, w, h, 28)) continue;

    const crateColors = ['#2e475d', '#8c4432', '#3d5846', '#6b5838'];
    obstacles.push({
      x,
      y,
      w,
      h,
      kind: isCrate ? 'crate' : isRock ? 'rock' : 'cover',
      color: isCrate
        ? crateColors[Math.floor(rng() * crateColors.length)]
        : isRock
          ? '#6d7379'
          : '#8a9198',
      height: isCrate ? 16 : isRock ? 12 : 10,
    });
  }

  // Add lush pine & coastal palm trees
  for (let i = 0; i < 95; i++) {
    const x = 210 + rng() * (WORLD_SIZE - 420);
    const y = 210 + rng() * (WORLD_SIZE - 420);
    if (overlapsBuilding(x - 36, y - 36, 72, 72, 24)) continue;
    if (overlapsObstacle(x - 24, y - 24, 48, 48, 16)) continue;
    if (trees.some((t) => Math.hypot(t.x - x, t.y - y) < 68)) continue;

    const nearCoast = x < 420 || x > WORLD_SIZE - 420 || y < 420 || y > WORLD_SIZE - 420;
    trees.push({
      x,
      y,
      trunkRadius: 10 + rng() * 3,
      canopyRadius: 34 + rng() * 14,
      kind: nearCoast ? 'palm' : 'pine',
      hueShift: (rng() - 0.5) * 14,
    });
  }

  // Spawn guaranteed high-value loot inside every building
  const pushLoot = (
    x: number,
    y: number,
    type: LootItem['type'],
    extra: Partial<LootItem> = {}
  ) => {
    loot.push({
      id: lootId++,
      x,
      y,
      type,
      bobOffset: rng() * Math.PI * 2,
      picked: false,
      ...extra,
    });
  };

  for (const b of buildings) {
    const cx = b.x + b.w / 2;
    const cy = b.y + b.h / 2;
    const wId = PRIMARY_WEAPONS[Math.floor(rng() * PRIMARY_WEAPONS.length)] as PrimaryWeaponId;
    pushLoot(cx - 28 + rng() * 18, cy - 16 + rng() * 32, 'weapon', { weaponId: wId });
    pushLoot(cx + 24 + rng() * 16, cy - 20 + rng() * 40, rng() < 0.55 ? 'armor' : 'helmet', {
      tier: rng() < 0.25 ? 3 : rng() < 0.65 ? 2 : 1,
    });
    pushLoot(cx + (rng() - 0.5) * 50, cy + 28, rng() < 0.5 ? 'medkit' : 'shield', {
      amount: rng() < 0.5 ? 1 : 2,
    });
    pushLoot(cx - 38, cy + 22, 'ammo', { amount: 30 });
  }

  // Spawn outdoor tactical loot near crates & open compounds
  for (let i = 0; i < 65; i++) {
    const x = 270 + rng() * (WORLD_SIZE - 540);
    const y = 270 + rng() * (WORLD_SIZE - 540);
    if (overlapsBuilding(x - 16, y - 16, 32, 32, 6)) continue;
    if (overlapsObstacle(x - 18, y - 18, 36, 36, 6)) continue;

    const roll = rng();
    if (roll < 0.28) {
      const wId = PRIMARY_WEAPONS[Math.floor(rng() * PRIMARY_WEAPONS.length)] as PrimaryWeaponId;
      pushLoot(x, y, 'weapon', { weaponId: wId });
    } else if (roll < 0.48) {
      pushLoot(x, y, 'medkit', { amount: 1 });
    } else if (roll < 0.68) {
      pushLoot(x, y, 'shield', { amount: 2 });
    } else if (roll < 0.84) {
      pushLoot(x, y, 'ammo', { amount: 28 });
    } else {
      pushLoot(x, y, rng() < 0.5 ? 'armor' : 'helmet', {
        tier: rng() < 0.3 ? 3 : rng() < 0.7 ? 2 : 1,
      });
    }
  }

  const allWalls: WallRect[] = [
    ...buildings.flatMap((b) => b.walls),
    ...obstacles,
  ];

  return {
    size: WORLD_SIZE,
    buildings,
    obstacles,
    allWalls,
    trees,
    pois,
    roads,
    loot,
  };
}
