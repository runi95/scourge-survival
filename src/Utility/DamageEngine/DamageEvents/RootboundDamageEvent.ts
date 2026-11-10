import { Unit } from "w3ts";
import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

export interface RootboundWeb {
  hero: Unit;
  // The enemies its roots hold
  bound: Set<Unit>;
}

// Rootbound's joined roots (see Rootbound.ts): 30% of the damage one of the
// enemies a web holds takes, from anything, goes to each of the others
export class RootboundDamageEvent implements DamageEvent {
  // The web each held enemy is in, by the enemy's handle id
  public static readonly WEBS = new Map<number, RootboundWeb>();

  public event(damageInstance: ExtendedDamageInstance): void {
    if (RootboundDamageEvent.WEBS.size === 0) return;
    if (damageInstance.damage < 1) return;
    // Damage passed on is not passed on again
    if (damageInstance.damageType === DAMAGE_TYPE_SLOW_POISON) return;

    const web = RootboundDamageEvent.WEBS.get(damageInstance.targetUnitId);
    if (web == null) return;
    for (const other of web.bound) {
      if (other.handle === damageInstance.target) continue;
      if (!other.isAlive()) continue;

      web.hero.damageTarget(
        other.handle,
        0.3 * damageInstance.damage,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_SLOW_POISON,
        WEAPON_TYPE_WHOKNOWS,
      );
    }
  }
}
