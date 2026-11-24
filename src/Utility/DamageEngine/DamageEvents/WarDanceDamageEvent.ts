import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

export interface WarDanceTotem {
  x: number;
  y: number;
  // 1 to 5, as the dance builds
  level: number;
}

// War Dance's damage boost: damage the player's units deal to the scourge's
// is 6% higher for every level of the highest War Dance totem of the player's
// within 700 of the unit dealing it (the dummies of its weapons too, which
// are made at the hero)
export class WarDanceDamageEvent implements DamageEvent {
  // The War Dance totems standing, by the id of the player they dance for
  public static readonly TOTEMS = new Map<number, WarDanceTotem[]>();

  public event(damageInstance: ExtendedDamageInstance): void {
    if (damageInstance.damage < 1) return;
    if (damageInstance.targetOwningPlayerId < 9) return;
    if (damageInstance.sourceOwningPlayerId > 8) return;
    const totems = WarDanceDamageEvent.TOTEMS.get(
      damageInstance.sourceOwningPlayerId,
    );
    if (totems == null || totems.length === 0) return;

    const x = GetUnitX(damageInstance.source);
    const y = GetUnitY(damageInstance.source);
    let level = 0;
    for (const totem of totems) {
      const dx = totem.x - x;
      const dy = totem.y - y;
      if (dx * dx + dy * dy <= 700 * 700 && totem.level > level) {
        level = totem.level;
      }
    }
    if (level > 0) damageInstance.damage *= 1 + 0.06 * level;
  }
}
