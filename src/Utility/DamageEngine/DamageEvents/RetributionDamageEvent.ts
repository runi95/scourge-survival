import { Unit } from "w3ts";
import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

// Retribution's spirits (see Retribution.ts): every attack a scourge unit
// lands on a hero holding it is handed to the recipe with the attacker
export class RetributionDamageEvent implements DamageEvent {
  // What every held Retribution does with an attacker, by the hero's handle
  // id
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
