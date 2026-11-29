import { Trigger } from "w3ts";
import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

export class ShadowBoltDamageEvent implements DamageEvent {
  private readonly shadowBoltUnitTypeId = FourCC("u01Q");
  private readonly academyNecromancerUnitTypeId = FourCC("u01Y");
  private readonly bonestitchBoltUnitTypeId = FourCC("u02I");
  private readonly shadowSpireUnitTypeId = FourCC("u026");
  private readonly curseAbilityId = FourCC("A016");
  private readonly maxLevel = 10;
  private readonly damagePerLevel = 0.1;
  private deathTrigger: Trigger;

  public event(damageInstance: ExtendedDamageInstance): void {
    if (damageInstance.damage < 1) return;
    if (damageInstance.targetOwningPlayerId < 9) return;
    if (damageInstance.sourceOwningPlayerId > 8) return;
    if (
      damageInstance.sourceUnitTypeId !== this.shadowBoltUnitTypeId &&
      damageInstance.sourceUnitTypeId !== this.academyNecromancerUnitTypeId &&
      damageInstance.sourceUnitTypeId !== this.bonestitchBoltUnitTypeId &&
      damageInstance.sourceUnitTypeId !== this.shadowSpireUnitTypeId
    )
      return;

    const target = damageInstance.target;
    const level = GetUnitAbilityLevel(target, this.curseAbilityId);
    damageInstance.damage *= 1 + this.damagePerLevel * level;

    this.registerDeaths();
    if (level === 0) UnitAddAbility(target, this.curseAbilityId);
    else if (level < this.maxLevel)
      SetUnitAbilityLevel(target, this.curseAbilityId, level + 1);
  }

  // The mark's skull is A016's art, not a buff's: a dead unit keeps its
  // abilities, so the skull would stay on the corpse till it decays. Taken
  // off as the unit dies, the skull plays its Death and is gone (made on the
  // first mark: triggers made as the map loads stop firing)
  private registerDeaths(): void {
    if (this.deathTrigger != null) return;
    this.deathTrigger = Trigger.create();
    this.deathTrigger.registerAnyUnitEvent(EVENT_PLAYER_UNIT_DEATH);
    this.deathTrigger.addAction(() => {
      const dying = GetTriggerUnit();
      if (GetUnitAbilityLevel(dying, this.curseAbilityId) > 0) {
        UnitRemoveAbility(dying, this.curseAbilityId);
      }
    });
  }
}
