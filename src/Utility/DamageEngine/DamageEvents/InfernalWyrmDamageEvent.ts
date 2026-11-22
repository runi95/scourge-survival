import { Effect, Timer, Unit } from "w3ts";
import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";
import { GameMap } from "../../../Game/GameMap";
import { TimerUtils } from "../../TimerUtils";

interface Burn {
  unit: Unit;
  // Hits since it caught fire, up to 10
  stacks: number;
  // Seconds of burning left
  left: number;
  // Whose hero the burn's damage comes from
  playerId: number;
  effect: Effect;
}

// An Infernal Wyrm's breath (see InfernalWyrm.ts) sets every enemy it hits on
// fire. The fire burns every second for 20 for every hit, up to 10 hits, and
// goes out 5 s after the last hit. Burning enemies by handle id, all ticked by
// one timer that runs while anything burns
export class InfernalWyrmDamageEvent implements DamageEvent {
  private static readonly burns = new Map<number, Burn>();
  private static timer: Timer | undefined;
  private readonly wyrmUnitTypeId = FourCC("u02X");

  public event(damageInstance: ExtendedDamageInstance): void {
    if (damageInstance.damage < 1) return;
    if (damageInstance.sourceUnitTypeId !== this.wyrmUnitTypeId) return;
    if (damageInstance.sourceOwningPlayerId > 8) return;
    if (damageInstance.targetOwningPlayerId < 9) return;

    const target = Unit.fromHandle(damageInstance.target);
    if (!target.isAlive()) return;
    InfernalWyrmDamageEvent.ignite(target, damageInstance.sourceOwningPlayerId);
  }

  private static ignite(target: Unit, playerId: number): void {
    const burn = InfernalWyrmDamageEvent.burns.get(target.id);
    if (burn != null) {
      burn.stacks = Math.min(10, burn.stacks + 1);
      burn.left = 5;
      burn.playerId = playerId;
      return;
    }

    InfernalWyrmDamageEvent.burns.set(target.id, {
      unit: target,
      stacks: 1,
      left: 5,
      playerId,
      effect: Effect.createAttachment(
        "Abilities/Spells/Other/BreathOfFire/BreathOfFireDamage.mdl",
        target,
        "chest",
      ),
    });
    if (InfernalWyrmDamageEvent.timer == null) {
      const t = TimerUtils.newTimer();
      InfernalWyrmDamageEvent.timer = t;
      t.start(1, true, () => InfernalWyrmDamageEvent.tick());
    }
  }

  private static tick(): void {
    const out: number[] = [];
    for (const [id, burn] of InfernalWyrmDamageEvent.burns) {
      if (!burn.unit.isAlive() || burn.left <= 0) {
        out.push(id);
        continue;
      }
      burn.left -= 1;
      const hero = GameMap.PLAYER_VEHICLES[burn.playerId]?.unit;
      if (hero == null) continue;
      hero.damageTarget(
        burn.unit.handle,
        20 * burn.stacks,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    }
    for (const id of out) {
      InfernalWyrmDamageEvent.burns.get(id).effect.destroy();
      InfernalWyrmDamageEvent.burns.delete(id);
    }

    if (InfernalWyrmDamageEvent.burns.size === 0) {
      TimerUtils.releaseTimer(InfernalWyrmDamageEvent.timer);
      InfernalWyrmDamageEvent.timer = undefined;
    }
  }
}
