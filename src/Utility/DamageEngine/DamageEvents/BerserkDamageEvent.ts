import { GameMap } from "../../../Game/GameMap";
import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

export class BerserkDamageEvent implements DamageEvent {
  public static READY_INSTANCES = 0;

  public event(damageInstance: ExtendedDamageInstance): void {
    if (damageInstance.damage < 1) return;
    if (BerserkDamageEvent.READY_INSTANCES === 0) return;

    const { sourceOwningPlayerId, targetOwningPlayerId } = damageInstance;
    const dealt = sourceOwningPlayerId < 9;
    // Between a player and the scourge only
    if (dealt === targetOwningPlayerId < 9) return;

    const vehicle =
      GameMap.PLAYER_VEHICLES[
        dealt ? sourceOwningPlayerId : targetOwningPlayerId
      ];
    if (vehicle?.unit == null) return;

    const berserkLevel = vehicle.upgradeMap.get("Berserk") ?? 0;
    if (berserkLevel < 1) return;

    damageInstance.damage *= dealt ? 1.5 : 1.3;
  }
}
