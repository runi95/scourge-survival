import { Effect, Trigger, Unit } from "w3ts";
import { GameMap } from "../../Game/GameMap";
import { Globals } from "../../Utility/Globals";
import { isStandable } from "../../Utility/Ground";
import { TimerUtils } from "../../Utility/TimerUtils";

// How far from the mark the tentacles rise: too close together for the hero
// to pass between them
const RADIUS = 128;
// From the mark to the tentacles rising, and how long they stay
const WARNING = 1.5;
const LIFE = 10;
// TentacleWarning.mdx's ring at scale 1 (tools/assets/tentacle_warning)
const RING = 74;

// With each Unholy Frenzy (A019), the Deathless Necromancer marks the ground
// under the hero, and shortly after four tentacles rise round the mark: a
// hero still standing there is shut in until they die or wither
export class Tentacles {
  private readonly abilityId = FourCC("A019");
  private readonly tentacleTypeId = FourCC("u033");

  constructor() {
    const trig = Trigger.create();
    trig.addAction(() => {
      if (GetSpellAbilityId() !== this.abilityId) return;

      const caster = Unit.fromEvent();
      const playerId = caster.owner.id - 9;
      const hero = GameMap.PLAYER_VEHICLES[playerId].unit;
      if (hero == null || !hero.isAlive()) return;

      this.mark(caster, playerId, hero.x, hero.y);
    });
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_CAST);
  }

  private mark(caster: Unit, playerId: number, x: number, y: number) {
    const warning = Effect.create("war3mapImported/TentacleWarning.mdx", x, y);
    warning.scale = RADIUS / RING;

    const t = TimerUtils.newTimer();
    t.start(WARNING, false, () => {
      TimerUtils.releaseTimer(t);
      warning.destroy();
      if (!caster.isAlive()) return;

      for (let i = 0; i < 4; i++) {
        const angle = (i * Math.PI) / 2;
        const tx = x + RADIUS * Math.cos(angle);
        const ty = y + RADIUS * Math.sin(angle);
        if (!isStandable(playerId, tx, ty)) continue;

        // Facing the mark
        const tentacle = Unit.create(
          caster.owner,
          this.tentacleTypeId,
          tx,
          ty,
          i * 90 + 180,
        );
        tentacle.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, LIFE);
        tentacle.setAnimation("birth");
        tentacle.queueAnimation("stand");
        Effect.create(
          "Objects/Spawnmodels/Undead/ImpaleTargetDust/ImpaleTargetDust.mdl",
          tx,
          ty,
        ).destroy();
      }
    });
  }
}
