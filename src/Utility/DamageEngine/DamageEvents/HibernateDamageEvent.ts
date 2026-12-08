import { Unit } from "w3ts";
import { Globals } from "../../Globals";
import { TimerUtils } from "../../TimerUtils";
import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

// Hibernate, the Druid of the Claw's E. The skill is a Reincarnation for its
// passive button that shows a cooldown: ready, it would raise a dead Druid,
// so the hit that sets it off can't kill him
export class HibernateDamageEvent implements DamageEvent {
  public static readonly ABILITY_ID = FourCC("A081");
  private readonly sleepAbilityId = FourCC("A083");
  private readonly sleepBuffId = FourCC("BUsl");
  private readonly dummyUnitId = FourCC("u000");

  public event(damageInstance: ExtendedDamageInstance): void {
    if (damageInstance.damage <= 0) return;
    if (damageInstance.targetOwningPlayerId > 8) return;

    const { target } = damageInstance;
    const abilityId = HibernateDamageEvent.ABILITY_ID;
    const level = GetUnitAbilityLevel(target, abilityId);
    if (level < 1) return;
    if (IsUnitIllusion(target)) return;
    if (BlzGetUnitAbilityCooldownRemaining(target, abilityId) > 0) return;

    const life = GetWidgetLife(target);
    if (life - damageInstance.damage >= 0.3 * BlzGetUnitMaxHP(target)) return;

    damageInstance.damage = Math.min(damageInstance.damage, life - 1);
    this.fallAsleep(Unit.fromHandle(target), level);
  }

  // A tenth of his maximum life back every second the Sleep lasts
  private fallAsleep(druid: Unit, level: number): void {
    const abilityId = HibernateDamageEvent.ABILITY_ID;
    // Its own cooldown, which Adept Training shortens
    druid.startAbilityCooldown(
      abilityId,
      BlzGetUnitAbilityCooldown(druid.handle, abilityId, level - 1),
    );
    const dummy = Unit.create(druid.owner, this.dummyUnitId, druid.x, druid.y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
    dummy.addAbility(this.sleepAbilityId);
    dummy.issueTargetOrder("sleep", druid);

    let slept = false;
    let ticks = 35;
    const t = TimerUtils.newTimer();
    t.start(0.1, true, () => {
      const asleep = druid.getAbilityLevel(this.sleepBuffId) > 0;
      if (asleep && druid.isAlive()) {
        slept = true;
        druid.life += druid.maxLife * 0.01;
      }
      if (--ticks > 0 && (asleep || !slept)) return;

      TimerUtils.releaseTimer(t);
    });
  }
}
