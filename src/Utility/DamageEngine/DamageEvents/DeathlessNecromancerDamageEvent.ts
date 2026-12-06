import { Unit } from "w3ts";
import { BlightRule, hasRule } from "../../../Game/Blight";
import { CREEP_TYPE } from "../../../Game/GameMap";
import { TimerUtils } from "../../TimerUtils";
import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

// With Unbound, the Deathless Necromancer takes every hit over SPREAD seconds
// instead of at once. The hit still lands, so on-hit effects see it, but it
// can't kill, and it is healed back right after (DeathlessNecromancerHeal);
// the same damage then comes off in even ticks
const SPREAD = 5;
const TICK = 0.1;
const TICKS = Math.round(SPREAD / TICK);

interface Spread {
  unit: Unit;
  // Damage a second it is taking now
  rate: number;
  // By tick slot: the rate that stops when the slot comes round again
  ends: number[];
  slot: number;
  // The last to damage it, credited with the kill
  source: Unit | undefined;
}

function isUnboundNecromancer(d: ExtendedDamageInstance): boolean {
  if (GetUnitTypeId(d.target) !== CREEP_TYPE.DEATHLESS_NECROMANCER) {
    return false;
  }
  const ownerId = d.targetOwningPlayerId;
  return (
    ownerId >= 9 && ownerId <= 17 && hasRule(ownerId - 9, BlightRule.UNBOUND)
  );
}

export class DeathlessNecromancerDamageEvent implements DamageEvent {
  // Set while it deals its own killing blow
  private static dealing = false;
  private static readonly spreads = new Map<number, Spread>();
  private static ticking = false;

  public event(damageInstance: ExtendedDamageInstance): void {
    if (DeathlessNecromancerDamageEvent.dealing) return;
    if (damageInstance.damage <= 0) return;
    if (!isUnboundNecromancer(damageInstance)) return;

    const target = Unit.fromHandle(damageInstance.target);
    DeathlessNecromancerDamageEvent.hold(
      target,
      damageInstance.damage,
      Unit.fromHandle(damageInstance.source),
    );
    // Never lethal at once
    damageInstance.damage = Math.min(
      damageInstance.damage,
      Math.max(0, target.life - 1),
    );
  }

  private static hold(unit: Unit, amount: number, source: Unit | undefined) {
    let spread = this.spreads.get(unit.id);
    if (spread == null) {
      const ends: number[] = [];
      for (let i = 0; i < TICKS; i++) ends.push(0);
      spread = { unit, rate: 0, ends, slot: 0, source };
      this.spreads.set(unit.id, spread);
    }
    const rate = amount / SPREAD;
    spread.rate += rate;
    // Stops when this slot comes round again, TICKS ticks from now
    spread.ends[spread.slot] += rate;
    if (source != null) spread.source = source;
    this.startTicking();
  }

  private static startTicking() {
    if (this.ticking) return;
    this.ticking = true;
    const t = TimerUtils.newTimer();
    t.start(TICK, true, () => {
      const done: number[] = [];
      this.spreads.forEach((spread, id) => {
        if (!spread.unit.isAlive()) {
          done.push(id);
          return;
        }
        spread.slot = (spread.slot + 1) % TICKS;
        const dealt = spread.rate * TICK;
        spread.rate -= spread.ends[spread.slot];
        spread.ends[spread.slot] = 0;
        if (dealt > 0) this.deal(spread, dealt);
        if (spread.rate < 1e-6 && spread.ends.every((e) => e === 0)) {
          done.push(id);
        }
      });
      for (const id of done) this.spreads.delete(id);
      if (this.spreads.size > 0) return;
      this.ticking = false;
      TimerUtils.releaseTimer(t);
    });
  }

  private static deal(spread: Spread, amount: number) {
    const { unit, source } = spread;
    const life = unit.life;
    if (life - amount > 0.405) {
      unit.life = life - amount;
      return;
    }

    // The killing blow, from the last to hit it
    this.dealing = true;
    if (source != null && source.isAlive()) {
      source.damageTarget(
        unit.handle,
        life + 100,
        false,
        false,
        ATTACK_TYPE_CHAOS,
        DAMAGE_TYPE_UNIVERSAL,
        WEAPON_TYPE_WHOKNOWS,
      );
    }
    this.dealing = false;
    if (unit.isAlive()) unit.kill();
  }
}

// Gives back what a hit took at once: DeathlessNecromancerDamageEvent spreads
// it out instead
export class DeathlessNecromancerHealEvent implements DamageEvent {
  public event(damageInstance: ExtendedDamageInstance): void {
    if (damageInstance.damage <= 0) return;
    if (!isUnboundNecromancer(damageInstance)) return;

    const target = Unit.fromHandle(damageInstance.target);
    if (!target.isAlive()) return;
    target.life += damageInstance.damage;
  }
}
