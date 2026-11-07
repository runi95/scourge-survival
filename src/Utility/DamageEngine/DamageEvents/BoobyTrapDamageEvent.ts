import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

export interface BoobyTrapWatch {
  struck: boolean;
}

// Booby Trap's trigger (see BoobyTrap.ts): an attack a scourge unit lands on
// a hero holding it
export class BoobyTrapDamageEvent implements DamageEvent {
  // Every held Booby Trap by its hero's handle id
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
