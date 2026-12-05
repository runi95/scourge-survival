import { MapPlayer, Timer } from "w3ts";
import { TimerUtils } from "../Utility/TimerUtils";
import { BlightRule, hasRule } from "./Blight";
import { GameMap } from "./GameMap";

interface GroundTile {
  x: number;
  y: number;
  // Tiles from the blight the island started with
  ring: number;
}

// The terrain's tile size: blight is laid one tile at a time, as a whole
// ring at once makes the game stutter
const TILE = 128;
const SPREAD_INTERVAL = 0.03;
const TICK = 0.25;

// The blight already on an island grows a tile further after every wave:
// from about a sixth of the ground to four fifths by the last wave, with the
// middle still clear. The hero loses 1% of its maximum life a second on any
// blight, 1% more for every second it stays
export class CreepingBlight {
  // By player: the island's unblighted walkable tiles, nearest the blight
  // first, and how many of them are blighted
  private readonly ground: GroundTile[][] = [];
  private readonly blighted: number[] = [];
  private readonly reach: number[] = [];
  private readonly spreading: (Timer | undefined)[] = [];
  // By player: seconds the hero has stood on blight without stepping off
  private readonly exposure: number[] = [];

  constructor() {
    TimerUtils.newTimer().start(TICK, true, () => this.hurtHeroes());
  }

  // As wave wavesCleared + 1 starts
  public spread(playerId: number, wavesCleared: number): void {
    if (!hasRule(playerId, BlightRule.CREEPING_BLIGHT)) return;
    if (wavesCleared < 1) return;

    this.reach[playerId] = wavesCleared;
    if (this.spreading[playerId] != null) return;

    const ground = this.groundOf(playerId);
    const scourge = MapPlayer.fromIndex(playerId + 9).handle;
    const t = TimerUtils.newTimer();
    this.spreading[playerId] = t;
    t.start(SPREAD_INTERVAL, true, () => {
      const next = this.blighted[playerId] ?? 0;
      const tile = ground[next];
      if (tile == null || tile.ring > this.reach[playerId]) {
        TimerUtils.releaseTimer(t);
        this.spreading[playerId] = undefined;
        return;
      }
      SetBlightPoint(scourge, tile.x, tile.y, true);
      this.blighted[playerId] = next + 1;
    });
  }

  // A breadth-first walk over the island's walkable tiles from its blight
  private groundOf(playerId: number): GroundTile[] {
    const known = this.ground[playerId];
    if (known != null) return known;

    const area = GameMap.PLAYER_AREAS[playerId];
    const columns = Math.floor((area.maxX - area.minX) / TILE);
    const rows = Math.floor((area.maxY - area.minY) / TILE);
    const tileX = (column: number) => area.minX + TILE / 2 + column * TILE;
    const tileY = (row: number) => area.minY + TILE / 2 + row * TILE;
    const walkable = (column: number, row: number) =>
      !IsTerrainPathable(tileX(column), tileY(row), PATHING_TYPE_WALKABILITY);

    // By column + row * columns: the ring, once reached
    const rings: number[] = [];
    const queue: [number, number][] = [];
    for (let column = 0; column < columns; column++) {
      for (let row = 0; row < rows; row++) {
        if (!walkable(column, row)) continue;
        if (!IsPointBlighted(tileX(column), tileY(row))) continue;
        rings[column + row * columns] = 0;
        queue.push([column, row]);
      }
    }

    const ground: GroundTile[] = [];
    for (let head = 0; head < queue.length; head++) {
      const [column, row] = queue[head];
      const ring = rings[column + row * columns] + 1;
      for (let dc = -1; dc <= 1; dc++) {
        for (let dr = -1; dr <= 1; dr++) {
          const c = column + dc;
          const r = row + dr;
          if (c < 0 || r < 0 || c >= columns || r >= rows) continue;
          if (rings[c + r * columns] != null || !walkable(c, r)) continue;
          rings[c + r * columns] = ring;
          queue.push([c, r]);
          ground.push({ x: tileX(c), y: tileY(r), ring });
        }
      }
    }
    this.ground[playerId] = ground;
    return ground;
  }

  private hurtHeroes(): void {
    for (const playerId of GameMap.ONLINE_PLAYER_ID_LIST) {
      if (!hasRule(playerId, BlightRule.CREEPING_BLIGHT)) continue;

      const vehicle = GameMap.PLAYER_VEHICLES[playerId];
      const hero = vehicle.unit;
      if (
        hero == null ||
        !hero.isAlive() ||
        vehicle.isArriving ||
        BlzIsUnitInvulnerable(hero.handle) ||
        !IsPointBlighted(hero.x, hero.y)
      ) {
        this.exposure[playerId] = 0;
        continue;
      }

      const exposure = (this.exposure[playerId] ?? 0) + TICK;
      this.exposure[playerId] = exposure;
      const perSecond = 0.01 * Math.ceil(exposure);
      hero.life -= hero.maxLife * perSecond * TICK;
    }
  }
}
