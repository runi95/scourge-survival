import { MapPlayer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { BlightRule, hasRule } from "../../../Game/Blight";
import { CREEP_TYPE } from "../../../Game/GameMap";
import { Globals } from "../../Globals";
import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

// With Unbound, whatever the Giant Skeleton Warrior damages is crippled: the
// Necromancer's Cripple, cast by a dummy
export class GiantSkeletonCrippleDamageEvent implements DamageEvent {
  private readonly crippleAbilityId = FourCC("A00C");
  private readonly dummyUnitTypeId = FourCC("u000");

  public event(damageInstance: ExtendedDamageInstance): void {
    if (damageInstance.damage < 1) return;
    if (damageInstance.sourceUnitTypeId !== CREEP_TYPE.GIANT_SKELETON_WARRIOR)
      return;
    if (damageInstance.sourceOwningPlayerId < 9) return;
    if (damageInstance.targetOwningPlayerId > 8) return;
    if (!hasRule(damageInstance.sourceOwningPlayerId - 9, BlightRule.UNBOUND))
      return;

    const target = Unit.fromHandle(damageInstance.target);
    if (!target.isAlive()) return;

    const dummy = Unit.create(
      MapPlayer.fromHandle(damageInstance.sourceOwningPlayer),
      this.dummyUnitTypeId,
      target.x,
      target.y,
    );
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
    dummy.addAbility(this.crippleAbilityId);
    dummy.issueTargetOrder(OrderId.Cripple, target);
  }
}
