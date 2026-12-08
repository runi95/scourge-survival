import { Trigger, Unit } from "w3ts";
import { TimerUtils } from "../../Utility/TimerUtils";

// The game's Bear Form morphs the Druid into his bear (E002), where Roar takes
// Rejuvenation's place at its level. Rejuvenation, hidden meanwhile, keeps the
// cooldown the two share, the one Adept Training shortens
export class BearForm {
  private readonly bearFormAbilityId = FourCC("A07U");
  private readonly bearUnitId = FourCC("E002");
  private readonly rejuvenationAbilityId = FourCC("A082");
  private readonly roarAbilityId = FourCC("A084");
  // Druids whose Roar stands in for Rejuvenation, by unit handle id
  private readonly roaring = new Set<number>();

  constructor() {
    const castTrig = Trigger.create();
    castTrig.addAction(() => {
      const abilityId = GetSpellAbilityId();
      if (abilityId === this.bearFormAbilityId) {
        this.follow(Unit.fromEvent());
      } else if (abilityId === this.roarAbilityId) {
        this.roared(Unit.fromEvent());
      }
    });
    castTrig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_EFFECT);

    const learnTrig = Trigger.create();
    learnTrig.addAction(() => {
      if (GetLearnedSkill() !== this.rejuvenationAbilityId) return;

      this.refresh(Unit.fromEvent());
    });
    learnTrig.registerAnyUnitEvent(EVENT_PLAYER_HERO_SKILL);
  }

  // The type changes as the morph ends, 1.45 s on: on the way back its
  // spell events have all come by then
  private follow(druid: Unit): void {
    let ticks = 30;
    const t = TimerUtils.newTimer();
    t.start(0.1, true, () => {
      this.refresh(druid);
      if (--ticks > 0) return;

      TimerUtils.releaseTimer(t);
    });
  }

  private refresh(druid: Unit): void {
    const level = druid.getAbilityLevel(this.rejuvenationAbilityId);
    if (level < 1) return;

    const bear = druid.typeId === this.bearUnitId;
    if (bear && !this.roaring.has(druid.id)) {
      this.roaring.add(druid.id);
      druid.disableAbility(this.rejuvenationAbilityId, true, true);
      druid.addAbility(this.roarAbilityId);
      const cooldown = druid.getAbilityCooldownRemaining(
        this.rejuvenationAbilityId,
      );
      if (cooldown > 0)
        druid.startAbilityCooldown(this.roarAbilityId, cooldown);
    } else if (!bear && this.roaring.has(druid.id)) {
      this.roaring.delete(druid.id);
      druid.removeAbility(this.roarAbilityId);
      druid.disableAbility(this.rejuvenationAbilityId, false, false);
    }
    if (bear) druid.setAbilityLevel(this.roarAbilityId, level);
  }

  // Once the game has started Roar's own cooldown, both take Rejuvenation's
  private roared(druid: Unit): void {
    const t = TimerUtils.newTimer();
    t.start(0, false, () => {
      TimerUtils.releaseTimer(t);
      const level = druid.getAbilityLevel(this.rejuvenationAbilityId);
      if (level < 1) return;

      const cooldown = BlzGetUnitAbilityCooldown(
        druid.handle,
        this.rejuvenationAbilityId,
        level - 1,
      );
      druid.startAbilityCooldown(this.rejuvenationAbilityId, cooldown);
      druid.startAbilityCooldown(this.roarAbilityId, cooldown);
    });
  }
}
