import { Unit } from "w3ts";
import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

export class CoupDeGraceDamageEvent implements DamageEvent {
  // By thrower handle id
  public static readonly THROWN = new Map<number, (struck: Unit) => void>();

  public event(damageInstance: ExtendedDamageInstance): void {
    if (CoupDeGraceDamageEvent.THROWN.size === 0) return;
    if (damageInstance.damage < 1) return;
    if (damageInstance.targetOwningPlayerId < 9) return;

    const strike = CoupDeGraceDamageEvent.THROWN.get(
      damageInstance.sourceUnitId,
    );
    if (strike == null) return;
    CoupDeGraceDamageEvent.THROWN.delete(damageInstance.sourceUnitId);
    strike(Unit.fromHandle(damageInstance.target));
  }
}
