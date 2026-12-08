import { GameMap } from "../Game/GameMap";

// Walkable ground in the player's own area
export function isStandable(playerId: number, x: number, y: number): boolean {
  const area = GameMap.PLAYER_AREAS[playerId];
  if (x < area.minX || x > area.maxX) return false;
  if (y < area.minY || y > area.maxY) return false;
  return !IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY);
}

// The standable point on the way from (fromX, fromY) to (toX, toY) nearest
// the end, or the start when there is none
export function lastStandable(
  playerId: number,
  fromX: number,
  fromY: number,
  toX: number,
  toY: number,
): [number, number] {
  const distance = Math.sqrt((toX - fromX) ** 2 + (toY - fromY) ** 2);
  const steps = Math.ceil(distance / 32);
  for (let i = steps; i > 0; i--) {
    const x = fromX + ((toX - fromX) * i) / steps;
    const y = fromY + ((toY - fromY) * i) / steps;
    if (isStandable(playerId, x, y)) return [x, y];
  }
  return [fromX, fromY];
}
