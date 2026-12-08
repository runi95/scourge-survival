import { Effect, Trigger, Unit } from "w3ts";
import { SpellShieldDamageEvent } from "../../Utility/DamageEngine/DamageEvents/SpellShieldDamageEvent";
import { TimerUtils } from "../../Utility/TimerUtils";

export class SpellShield {
  private readonly spellShieldAbilityId = FourCC("A07F");

  constructor() {
    const trig = Trigger.create();
    trig.addAction(() => {
      if (GetSpellAbilityId() !== this.spellShieldAbilityId) return;

      this.raise(Unit.fromEvent());
    });
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_EFFECT);
  }

  private raise(spellbreaker: Unit): void {
    const id = spellbreaker.id;
    const shields = SpellShieldDamageEvent.SHIELDS;
    shields.set(id, (shields.get(id) ?? 0) + 1);
    spellbreaker.removeBuffs(false, true);
    Effect.createAttachment(
      "Abilities/Spells/Items/SpellShieldAmulet/SpellShieldCaster.mdl",
      spellbreaker,
      "origin",
    ).destroy();
    // Mana Shield's bubble with a Death sequence
    const bubble = Effect.createAttachment(
      "war3mapImported/SpiritBarrier.mdx",
      spellbreaker,
      "origin",
    );

    let ticks = 80;
    const t = TimerUtils.newTimer();
    t.start(0.1, true, () => {
      if (--ticks > 0 && spellbreaker.isAlive()) {
        spellbreaker.removeBuffs(false, true);
        return;
      }

      TimerUtils.releaseTimer(t);
      bubble.destroy();
      const left = (shields.get(id) ?? 1) - 1;
      if (left > 0) shields.set(id, left);
      else shields.delete(id);
    });
  }
}
