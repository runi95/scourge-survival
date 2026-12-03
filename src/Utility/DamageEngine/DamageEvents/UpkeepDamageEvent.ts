import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

export class UpkeepDamageEvent implements DamageEvent {
  // By scourge player id, set by the Spawner when its creep count changes
  public static readonly MULTIPLIER: number[] = [];

  public event(damageInstance: ExtendedDamageInstance): void {
    const multiplier =
      UpkeepDamageEvent.MULTIPLIER[damageInstance.sourceOwningPlayerId];
    if (multiplier == null || multiplier === 1) return;
    if (damageInstance.targetOwningPlayerId > 8) return;

    damageInstance.damage *= multiplier;
  }
}
