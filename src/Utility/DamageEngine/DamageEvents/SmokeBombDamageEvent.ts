import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

export interface SmokeCloud {
  x: number;
  y: number;
}

// Smoke Bomb's blindness (see SmokeBomb.ts): a scourge unit inside one of a
// player's clouds deals half damage to that player's units
export class SmokeBombDamageEvent implements DamageEvent {
  // Clouds by player id
  public static readonly CLOUDS: SmokeCloud[][] = [];

  public event(damageInstance: ExtendedDamageInstance): void {
    if (damageInstance.damage <= 0) return;
    if (damageInstance.sourceOwningPlayerId < 9) return;
    if (damageInstance.targetOwningPlayerId > 8) return;

    const clouds =
      SmokeBombDamageEvent.CLOUDS[damageInstance.targetOwningPlayerId];
    if (clouds == null || clouds.length === 0) return;
    const x = GetUnitX(damageInstance.source);
    const y = GetUnitY(damageInstance.source);
    for (const cloud of clouds) {
      if ((cloud.x - x) ** 2 + (cloud.y - y) ** 2 > 350 * 350) continue;
      damageInstance.damage *= 0.5;
      return;
    }
  }
}
