import type { Unit } from "w3ts";
import { BlightRule, hasRule } from "./Blight";
import { CREEP_TYPE } from "./GameMap";

const BOSSES = new Set<number>([
  CREEP_TYPE.GIANT_SKELETON_WARRIOR,
  CREEP_TYPE.ANCIENT_SKELETAL_MAGE,
  CREEP_TYPE.CRAZED_GHOUL,
  CREEP_TYPE.DEATHLESS_NECROMANCER,
]);

// A bag of 10 creeps holds exactly one champion, at a random place: never two
// in a row, never a long wait
export class Champions {
  // By player: how far into the bag the next creep is, and the champion's place
  private readonly bagPosition: number[] = [];
  private readonly championAt: number[] = [];

  public spawned(playerId: number, creep: Unit): void {
    if (!hasRule(playerId, BlightRule.CHAMPIONS)) return;
    if (BOSSES.has(creep.typeId)) return;

    const position = this.bagPosition[playerId] ?? 0;
    if (position === 0) this.championAt[playerId] = GetRandomInt(0, 9);
    this.bagPosition[playerId] = (position + 1) % 10;
    if (position === this.championAt[playerId]) this.promote(creep);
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
