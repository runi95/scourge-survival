import { Trigger, Unit } from "w3ts";
import { Globals } from "../../Utility/Globals";
import { TimerUtils } from "../../Utility/TimerUtils";

export class Sentinel {
  private readonly sentinelAbilityId: number = FourCC("A00R");
  // By ability level
  private readonly dummyUnitIds = [
    FourCC("u01D"),
    FourCC("u01E"),
    FourCC("u01F"),
    FourCC("u01G"),
    FourCC("u01H"),
  ];

  constructor() {
    const trig = Trigger.create();
    trig.addAction(() => {
      if (GetSpellAbilityId() !== this.sentinelAbilityId) return;

      const caster = Unit.fromEvent();
      const level = caster.getAbilityLevel(this.sentinelAbilityId);
      const targetX = GetSpellTargetX();
      const targetY = GetSpellTargetY();

      const dummyUnitId = this.dummyUnitIds[level - 1] ?? this.dummyUnitIds[0];

      const t = TimerUtils.newTimer();
      t.start(1, false, () => {
        TimerUtils.releaseTimer(t);

        const dummy = Unit.create(caster.owner, dummyUnitId, targetX, targetY);
        dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 60);
      });
    });
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_EFFECT);
  }
}
