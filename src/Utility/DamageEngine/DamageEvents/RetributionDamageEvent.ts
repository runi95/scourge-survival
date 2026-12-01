import { Unit } from "w3ts";
import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

export class RetributionDamageEvent implements DamageEvent {
  // By hero handle id
  public static readonly HEROES = new Map<
    number,
    ((this: void, attacker: Unit) => void)[]
  >();

  public event(damageInstance: ExtendedDamageInstance): void {
    if (RetributionDamageEvent.HEROES.size === 0) return;
    if (!damageInstance.isAttack) return;
    if (damageInstance.sourceOwningPlayerId < 9) return;

    const held = RetributionDamageEvent.HEROES.get(damageInstance.targetUnitId);
    if (held == null) return;
    const attacker = Unit.fromHandle(damageInstance.source);
    for (const struck of held) struck(attacker);
  }
}
