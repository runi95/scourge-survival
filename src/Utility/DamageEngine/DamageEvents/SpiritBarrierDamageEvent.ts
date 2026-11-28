import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

export interface SpiritBarrierState {
  // What is left of it
  life: number;
  // Seconds since an enemy last hurt the hero
  calm: number;
  // A blow broke it since its weapon last looked
  broken: boolean;
  // Damage it has soaked up and not yet sent out as lightning arcs
  stored: number;
}

// Spirit Barrier's shield (see SpiritBarrier.ts): the damage a scourge unit
// deals to a hero holding one goes into its barriers instead, the first one
// it got until that breaks, then the next
export class SpiritBarrierDamageEvent implements DamageEvent {
  // Every held Spirit Barrier by its hero's handle id, in the order they came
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
