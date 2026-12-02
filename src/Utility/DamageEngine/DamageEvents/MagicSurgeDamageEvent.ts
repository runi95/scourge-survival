import { GameMap } from "../../../Game/GameMap";
import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

export class MagicSurgeDamageEvent implements DamageEvent {
  public static READY_INSTANCES = 0;

  public event(damageInstance: ExtendedDamageInstance): void {
    if (damageInstance.damage < 1) return;
    if (damageInstance.sourceOwningPlayerId > 8) return;
    if (damageInstance.targetOwningPlayerId < 9) return;
    if (MagicSurgeDamageEvent.READY_INSTANCES === 0) return;

    const vehicle =
      GameMap.PLAYER_VEHICLES[damageInstance.sourceOwningPlayerId];
    if (vehicle.unit == null) return;

    const magicSurgeLevel = vehicle.upgradeMap.get("Magic Surge") ?? 0;
    if (magicSurgeLevel < 1) return;

    // +1% per % of mana missing
    damageInstance.damage *= 2 - GetUnitManaPercent(vehicle.unit.handle) / 100;
  }
}
