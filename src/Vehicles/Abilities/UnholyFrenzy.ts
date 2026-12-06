import { Trigger, Unit } from "w3ts";
import { Globals } from "../../Utility/Globals";
import { OrderId } from "w3ts/globals/order";
import { BlightRule, hasRule } from "../../Game/Blight";

// Its attack speed bonus (A01S), below Dark Mastery and from it up
const ATTACK_SPEED = 1;
const MASTERED_ATTACK_SPEED = 2;

export class UnholyFrenzy {
  private readonly unholyFrenzyTrigAbilityId = FourCC("A019");
  private readonly unholyFrenzyAbilityId = FourCC("A01S");

  private readonly dummyUnitId: number = FourCC("u000");

  constructor() {
    const unholyFrenzyTrig = Trigger.create();
    unholyFrenzyTrig.addAction(() => {
      const ability = GetSpellAbilityId();
      if (ability !== this.unholyFrenzyTrigAbilityId) return;

      const triggeringUnit = Unit.fromEvent();
      const { owner } = triggeringUnit;
      const dummy = CreateUnit(
        owner.handle,
        this.dummyUnitId,
        triggeringUnit.x,
        triggeringUnit.y,
        0,
      );
      UnitApplyTimedLife(dummy, Globals.TIMED_LIFE_BUFF_ID, 3);
      UnitAddAbility(dummy, this.unholyFrenzyAbilityId);
      BlzSetAbilityRealLevelField(
        BlzGetUnitAbility(dummy, this.unholyFrenzyAbilityId),
        ABILITY_RLF_ATTACK_SPEED_BONUS_PERCENT,
        0,
        hasRule(owner.id - 9, BlightRule.DARK_MASTERY)
          ? MASTERED_ATTACK_SPEED
          : ATTACK_SPEED,
      );
      IssueTargetOrderById(dummy, OrderId.Unholyfrenzy, triggeringUnit.handle);
    });

    unholyFrenzyTrig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_CAST);
  }
}
