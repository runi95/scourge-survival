import type { Unit } from "w3ts";
import { BlightRule, hasRule } from "./Blight";
import { CREEP_TYPE } from "./GameMap";
import type { Wave } from "./Waves/Wave";

const BOSSES = new Set<number>([
  CREEP_TYPE.GIANT_SKELETON_WARRIOR,
  CREEP_TYPE.ANCIENT_SKELETAL_MAGE,
  CREEP_TYPE.CRAZED_GHOUL,
  CREEP_TYPE.DEATHLESS_NECROMANCER,
  CREEP_TYPE.COLOSSAL_GARGOYLE,
  CREEP_TYPE.ELDER_FROST_WYRM,
]);

// Each wave makes one in every 10 of its creeps a champion, and at least
// one, at random places among them; bosses never
export class Champions {
  // By player: how many of the wave's creeps have spawned, and which of them
  // (by spawn order) become champions
  private readonly spawnedCount: number[] = [];
  private readonly championsAt: Set<number>[] = [];

  public waveStarted(playerId: number, wave: Wave): void {
    const places = new Set<number>();
    this.spawnedCount[playerId] = 0;
    this.championsAt[playerId] = places;
    if (!hasRule(playerId, BlightRule.CHAMPIONS)) return;

    let creeps = 0;
    for (const portal of wave.portals) {
      for (const { count, unitTypeId } of portal) {
        if (!BOSSES.has(unitTypeId)) creeps += count;
      }
    }
    if (creeps === 0) return;
    const champions = Math.max(1, Math.floor(creeps / 10));
    while (places.size < champions) {
      places.add(GetRandomInt(0, creeps - 1));
    }
  }

  public spawned(playerId: number, creep: Unit): void {
    if (BOSSES.has(creep.typeId)) return;

    const place = this.spawnedCount[playerId] ?? 0;
    this.spawnedCount[playerId] = place + 1;
    if (this.championsAt[playerId]?.has(place)) this.promote(creep);
  }

  private promote(creep: Unit): void {
    const u = creep.handle;
    const scale = BlzGetUnitRealField(u, UNIT_RF_SCALING_VALUE) * 1.35;
    SetUnitScale(u, scale, scale, scale);

    BlzSetUnitMaxHP(u, BlzGetUnitMaxHP(u) * 3);
    SetUnitState(u, UNIT_STATE_LIFE, BlzGetUnitMaxHP(u));
    // Twice the base and twice the dice: twice the average, on both weapons
    for (const weapon of [0, 1]) {
      BlzSetUnitBaseDamage(u, BlzGetUnitBaseDamage(u, weapon) * 2, weapon);
      BlzSetUnitDiceNumber(u, BlzGetUnitDiceNumber(u, weapon) * 2, weapon);
    }
    BlzSetUnitName(u, `Champion ${GetUnitName(u)}`);
  }
}
