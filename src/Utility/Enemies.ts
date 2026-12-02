import { MapPlayer, Unit } from "w3ts";

export interface EnemyFilter {
  // Ground units only
  ground?: boolean;
  // Also those the owner can't see; a dummy can't be ordered at them
  unseen?: boolean;
}

// Alive, an enemy of owner and not a structure
export function isTarget(
  u: Unit,
  owner: MapPlayer,
  filter: EnemyFilter = {},
): boolean {
  if (!u.isAlive()) return false;
  if (!filter.unseen && !u.isVisible(owner)) return false;
  if (!u.isEnemy(owner)) return false;
  if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return false;
  if (filter.ground && u.isUnitType(UNIT_TYPE_FLYING)) return false;
  return true;
}

// The targets within range of (x, y)
export function enemiesInRange(
  owner: MapPlayer,
  x: number,
  y: number,
  range: number,
  filter: EnemyFilter = {},
): Unit[] {
  const enemies: Unit[] = [];
  // Not GetUnitsInRangeOfLocAll: its DestroyBoolExpr(null) breaks every event
  // registered with a null filter
  const grp = CreateGroup();
  GroupEnumUnitsInRange(grp, x, y, range, null);
  ForGroup(grp, () => {
    const u = Unit.fromEnum();
    if (isTarget(u, owner, filter)) enemies.push(u);
  });
  DestroyGroup(grp);
  return enemies;
}

// The one nearest (x, y)
export function nearest(units: Unit[], x: number, y: number): Unit | undefined {
  let best: Unit | undefined;
  let bestDistance = 0;
  for (const u of units) {
    const d = (u.x - x) ** 2 + (u.y - y) ** 2;
    if (best == null || d < bestDistance) {
      best = u;
      bestDistance = d;
    }
  }
  return best;
}

// The one with the most units within radius of it, itself included
export function densest(units: Unit[], radius: number): Unit | undefined {
  let best: Unit | undefined;
  let most = 0;
  for (const u of units) {
    let around = 0;
    for (const v of units) {
      const dx = v.x - u.x;
      const dy = v.y - u.y;
      if (dx * dx + dy * dy <= radius * radius) around++;
    }
    if (around > most) {
      best = u;
      most = around;
    }
  }
  return best;
}
