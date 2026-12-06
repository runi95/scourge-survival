import { Effect, Timer, Trigger, Unit } from "w3ts";
import { BlightRule, hasRule } from "../../Game/Blight";
import { AntiMagicShellDamageEvent } from "../../Utility/DamageEngine/DamageEvents/AntiMagicShellDamageEvent";
import { enemiesInRange } from "../../Utility/Enemies";
import { TimerUtils } from "../../Utility/TimerUtils";

// How long the shell lasts, below Dark Mastery and from it up
const DURATION = 5;
const MASTERED_DURATION = 10;
// With Unbound, the shell bursts as it ends, dealing all it absorbed to the
// player's units around the mage
const BURST_RADIUS = 500;

export class AntiMagicShell {
  private readonly antiMagicShellAbilityId = FourCC("A01N");
  private readonly antiMagicShellEffectAbilityId = FourCC("A01E");

  constructor() {
    const antiMagicShellTrig = Trigger.create();
    antiMagicShellTrig.addAction(() => {
      const ability = GetSpellAbilityId();
      if (ability !== this.antiMagicShellAbilityId) return;

      const triggeringUnit = Unit.fromEvent();
      const { owner } = triggeringUnit;
      const ownerId = owner.id;
      AntiMagicShellDamageEvent.UNIT_ID[ownerId] = triggeringUnit.id;
      AntiMagicShellDamageEvent.ABSORBED[ownerId] = 0;

      triggeringUnit.addAbility(this.antiMagicShellEffectAbilityId);
      const playerId = ownerId - 9;
      const t: Timer = TimerUtils.newTimer();
      t.start(
        hasRule(playerId, BlightRule.DARK_MASTERY)
          ? MASTERED_DURATION
          : DURATION,
        false,
        () => {
          TimerUtils.releaseTimer(t);
          AntiMagicShellDamageEvent.UNIT_ID[ownerId] = null;
          triggeringUnit.removeAbility(this.antiMagicShellEffectAbilityId);
          const absorbed = AntiMagicShellDamageEvent.ABSORBED[ownerId];
          AntiMagicShellDamageEvent.ABSORBED[ownerId] = 0;
          if (!hasRule(playerId, BlightRule.UNBOUND)) return;
          if (!triggeringUnit.isAlive() || absorbed < 1) return;
          this.burst(triggeringUnit, absorbed);
        },
      );
    });

    antiMagicShellTrig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_CAST);
  }

  private burst(mage: Unit, damage: number) {
    const { x, y } = mage;
    Effect.create(
      "Abilities/Spells/Human/ThunderClap/ThunderClapCaster.mdl",
      x,
      y,
    ).destroy();
    Effect.create(
      "Abilities/Spells/Undead/DeathCoil/DeathCoilSpecialArt.mdl",
      x,
      y,
    ).destroy();
    for (const u of enemiesInRange(mage.owner, x, y, BURST_RADIUS, {
      unseen: true,
    })) {
      mage.damageTarget(
        u.handle,
        damage,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    }
  }
}
