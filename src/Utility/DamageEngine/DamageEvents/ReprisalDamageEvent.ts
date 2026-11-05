import { Unit } from "w3ts";
import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

export interface ReprisalWatch {
  attacker: Unit | undefined;
  blows: number;
}

// Reprisal's heat (see Reprisal.ts): every blow a scourge unit lands on a hero
// holding it counts, and the last one to land is remembered
export class ReprisalDamageEvent implements DamageEvent {
  // Heroes with Reprisal by handle id
  public static readonly WATCHES = new Map<number, ReprisalWatch>();

  public event(damageInstance: ExtendedDamageInstance): void {
    if (ReprisalDamageEvent.WATCHES.size === 0) return;
    if (damageInstance.sourceOwningPlayerId < 9) return;

    const watch = ReprisalDamageEvent.WATCHES.get(damageInstance.targetUnitId);
    if (watch == null) return;
    watch.attacker = Unit.fromHandle(damageInstance.source);
    watch.blows++;
  }
}
