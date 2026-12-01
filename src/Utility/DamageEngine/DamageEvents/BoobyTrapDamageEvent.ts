import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

export interface BoobyTrapWatch {
  struck: boolean;
}

export class BoobyTrapDamageEvent implements DamageEvent {
  // By hero handle id
  public static readonly WATCHES = new Map<number, BoobyTrapWatch[]>();

  public event(damageInstance: ExtendedDamageInstance): void {
    if (BoobyTrapDamageEvent.WATCHES.size === 0) return;
    if (!damageInstance.isAttack) return;
    if (damageInstance.sourceOwningPlayerId < 9) return;

    const watches = BoobyTrapDamageEvent.WATCHES.get(
      damageInstance.targetUnitId,
    );
    if (watches == null) return;
    for (const watch of watches) watch.struck = true;
  }
}
