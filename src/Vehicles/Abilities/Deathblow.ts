import { Timer, Trigger, Unit } from "w3ts";
import { DeathblowDamageEvent } from "../../Utility/DamageEngine/DamageEvents/DeathblowDamageEvent";
import { TimerUtils } from "../../Utility/TimerUtils";

export class Deathblow {
  private readonly deathblowAbilityId = FourCC("A01K");
  private readonly deathblowEffectAbilityId = FourCC("A01L");

  constructor() {
    const deathblowTrig = Trigger.create();
    deathblowTrig.addAction(() => {
      const ability = GetSpellAbilityId();
      if (ability !== this.deathblowAbilityId) return;

      const triggeringUnit = Unit.fromEvent();
      const unitId = triggeringUnit.id;
      DeathblowDamageEvent.ARMED[unitId] = true;

      triggeringUnit.addAbility(this.deathblowEffectAbilityId);
      const t: Timer = TimerUtils.newTimer();
      t.start(5, false, () => {
        TimerUtils.releaseTimer(t);
        DeathblowDamageEvent.ARMED[unitId] = false;
        triggeringUnit.removeAbility(this.deathblowEffectAbilityId);
      });
    });

    deathblowTrig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_CAST);
  }
}
