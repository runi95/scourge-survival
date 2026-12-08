import { Effect, Trigger, Unit } from "w3ts";
import { TimerUtils } from "../../Utility/TimerUtils";

export class ShedSkin {
  private readonly shedSkinAbilityId = FourCC("A07R");
  private readonly heal = [75, 110, 145, 180, 215];

  constructor() {
    const trig = Trigger.create();
    trig.addAction(() => {
      if (GetSpellAbilityId() !== this.shedSkinAbilityId) return;

      const fiend = Unit.fromEvent();
      const level = fiend.getAbilityLevel(this.shedSkinAbilityId);
      fiend.life += this.heal[level - 1];
      Effect.createAttachment(
        "Abilities/Spells/Items/AIhe/AIheTarget.mdl",
        fiend,
        "origin",
      ).destroy();
      this.leaveHusk(fiend);
    });
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_EFFECT);
  }

  // The old skin, pale and still where it stood, fading over 2 seconds
  private leaveHusk(fiend: Unit): void {
    const husk = Effect.create(
      "Units/Undead/CryptFiend/CryptFiend.mdl",
      fiend.x,
      fiend.y,
    );
    husk.setYaw(fiend.facing * bj_DEGTORAD);
    husk.setColor(170, 165, 140);
    husk.setAlpha(180);
    husk.playAnimation(ANIM_TYPE_STAND);
    husk.setTimeScale(0);

    let ticks = 20;
    const t = TimerUtils.newTimer();
    t.start(0.1, true, () => {
      husk.setAlpha(Math.floor((180 * --ticks) / 20));
      if (ticks > 0) return;

      TimerUtils.releaseTimer(t);
      // Silent: a unit's model plays its death sound as it is destroyed
      husk.setAlpha(0);
      husk.setTimeScale(0);
      husk.destroy();
    });
  }
}
