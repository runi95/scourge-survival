import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

export interface SpiritBarrierState {
  life: number;
  // Seconds since the hero was last hurt
  calm: number;
  // Broke since the weapon's last tick
  broken: boolean;
  // Absorbed damage not yet sent out as arcs
  stored: number;
}

export class SpiritBarrierDamageEvent implements DamageEvent {
  // By hero handle id, oldest first
  public static readonly BARRIERS = new Map<number, SpiritBarrierState[]>();

  public event(damageInstance: ExtendedDamageInstance): void {
    if (SpiritBarrierDamageEvent.BARRIERS.size === 0) return;
    if (damageInstance.damage <= 0) return;
    if (damageInstance.sourceOwningPlayerId < 9) return;

    const barriers = SpiritBarrierDamageEvent.BARRIERS.get(
      damageInstance.targetUnitId,
    );
    if (barriers == null) return;
    for (const barrier of barriers) {
      barrier.calm = 0;
      if (barrier.life <= 0 || damageInstance.damage <= 0) continue;

      const absorbed = Math.min(damageInstance.damage, barrier.life);
      barrier.life -= absorbed;
      barrier.stored += absorbed;
      damageInstance.damage -= absorbed;
      if (barrier.life < 0.01) {
        barrier.life = 0;
        barrier.broken = true;
      }
    }
  }
}
