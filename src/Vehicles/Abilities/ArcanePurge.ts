import { Effect, Trigger, Unit } from "w3ts";
import { enemiesInRange } from "../../Utility/Enemies";

export class ArcanePurge {
  private readonly arcanePurgeAbilityId = FourCC("A085");
  private readonly baseDamage = [60, 100, 140, 180, 220];

  constructor() {
    const trig = Trigger.create();
    trig.addAction(() => {
      if (GetSpellAbilityId() !== this.arcanePurgeAbilityId) return;

      this.purge(Unit.fromEvent(), GetSpellTargetX(), GetSpellTargetY());
    });
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_EFFECT);
  }

  private purge(spellbreaker: Unit, x: number, y: number): void {
    const level = spellbreaker.getAbilityLevel(this.arcanePurgeAbilityId);
    const damage = this.baseDamage[level - 1] + spellbreaker.getAgility(true);

    const burst = Effect.create(
      "Abilities/Spells/Human/DispelMagic/DispelMagicTarget.mdl",
      x,
      y,
    );
    burst.scale = 1.25;
    burst.destroy();

    for (const u of enemiesInRange(spellbreaker.owner, x, y, 250, {
      unseen: true,
    })) {
      // Every buff and debuff, auras too; a summon's timed life is none
      const buffs = UnitCountBuffsEx(
        u.handle,
        true,
        true,
        false,
        false,
        false,
        true,
        false,
      );
      Effect.createAttachment(
        "Abilities/Spells/Human/Feedback/SpellBreakerAttack.mdl",
        u,
        "chest",
      ).destroy();
      spellbreaker.damageTarget(
        u.handle,
        damage * (1 + 0.1 * buffs),
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    }
  }
}
