import { Unit } from "w3ts";
import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

// Nightshade (see Nightshade.ts): remembers the enemy that last struck each
// hero that carries a Nightshade
export class NightshadeDamageEvent implements DamageEvent {
  // How many Nightshade items each hero carries, by handle id
  public static readonly WATCHED = new Map<number, number>();
  // The enemy that last struck each watched hero, by the hero's handle id
  public static readonly LAST_ATTACKER = new Map<number, Unit>();

  public event(damageInstance: ExtendedDamageInstance): void {
    if (NightshadeDamageEvent.WATCHED.size === 0) return;
    if (!damageInstance.isAttack) return;
    if (damageInstance.targetOwningPlayerId > 8) return;
    if (damageInstance.sourceOwningPlayerId < 9) return;
    if (!NightshadeDamageEvent.WATCHED.has(damageInstance.targetUnitId)) return;

    NightshadeDamageEvent.LAST_ATTACKER.set(
      damageInstance.targetUnitId,
      Unit.fromHandle(damageInstance.source),
    );
  }
}
