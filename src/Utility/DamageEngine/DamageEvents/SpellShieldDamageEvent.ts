import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

export class SpellShieldDamageEvent implements DamageEvent {
  // Shields up, by unit handle id
  public static readonly SHIELDS = new Map<number, number>();

  public event(damageInstance: ExtendedDamageInstance): void {
    if (damageInstance.damage <= 0) return;
    if (damageInstance.targetOwningPlayerId > 8) return;
    if (damageInstance.sourceOwningPlayerId < 9) return;
    if (
      (SpellShieldDamageEvent.SHIELDS.get(damageInstance.targetUnitId) ?? 0) < 1
    )
      return;
    if (
      damageInstance.isAttack &&
      damageInstance.attackType !== ATTACK_TYPE_MAGIC
    )
      return;

    damageInstance.damage = 0;
  }
}
