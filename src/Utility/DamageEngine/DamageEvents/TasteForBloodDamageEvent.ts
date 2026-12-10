import { GameMap } from "../../../Game/GameMap";
import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

// Every attack a creep lands on the hero for more than 0 damage raises its
// Taste For Blood a level: +5 damage a level, up to 20 levels. Permanent, so
// a morph (a Gargoyle back from stone, the Colossal Gargoyle landing) keeps it
export class TasteForBloodDamageEvent implements DamageEvent {
  // By scourge player id
  public static readonly IS_ENABLED: boolean[] = [];

  private readonly abilityId = FourCC("A08B");

  public event(damageInstance: ExtendedDamageInstance): void {
    if (damageInstance.damage <= 0) return;
    if (!damageInstance.isAttack) return;
    if (
      !TasteForBloodDamageEvent.IS_ENABLED[damageInstance.sourceOwningPlayerId]
    )
      return;
    if (damageInstance.targetOwningPlayerId > 8) return;

    const hero =
      GameMap.PLAYER_VEHICLES[damageInstance.targetOwningPlayerId]?.unit;
    if (hero == null || hero.handle !== damageInstance.target) return;

    const creep = damageInstance.source;
    const level = GetUnitAbilityLevel(creep, this.abilityId);
    if (level === 0) {
      UnitAddAbility(creep, this.abilityId);
      UnitMakeAbilityPermanent(creep, true, this.abilityId);
    } else if (level < 20) {
      SetUnitAbilityLevel(creep, this.abilityId, level + 1);
    }
  }
}
