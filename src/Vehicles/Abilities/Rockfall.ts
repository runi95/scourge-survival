import { Effect, Point, Trigger, Unit } from "w3ts";
import { TimerUtils } from "../../Utility/TimerUtils";
import { GameMap } from "../../Game/GameMap";

// When a Crazed Ghoul casts Rockfall (A01Q, every 20 s), for 10 s every 2.5 s
// sand starts falling onto the spot where its player's hero stands: 2 s later
// a boulder lands there, 600 damage to the hero if it is still within 160 of
// the spot. A cast while one lasts does nothing
export class Rockfall {
  private readonly rockfallTrig: Trigger;
  private readonly rockfallAbilityId = FourCC("A01Q");
  // For the ground's height under a falling boulder
  private readonly at = Point.create(0, 0);
  private readonly falling: boolean[] = [];

  constructor() {
    this.rockfallTrig = Trigger.create();
    this.rockfallTrig.addAction(() => {
      const ability = GetSpellAbilityId();
      if (ability !== this.rockfallAbilityId) return;

      const caster = Unit.fromEvent();
      const playerId = caster.owner.id - 9;
      const hero = GameMap.PLAYER_VEHICLES[playerId].unit;
      if (hero == null || this.falling[playerId]) return;

      this.falling[playerId] = true;
      this.rockfall(caster, playerId);

      let falls = 1;
      const t = TimerUtils.newTimer();
      t.start(2.5, true, () => {
        if (falls < 4) {
          falls++;
          this.rockfall(caster, playerId);
          return;
        }
        this.falling[playerId] = false;
        TimerUtils.releaseTimer(t);
      });
    });

    this.rockfallTrig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_CAST);
  }

  // Sand trickles down where the hero stands; 1.4 s later a boulder starts
  // falling from 900 above the spot and lands 0.6 s after that
  private rockfall(caster: Unit, playerId: number) {
    const hero = GameMap.PLAYER_VEHICLES[playerId].unit;
    if (hero == null || !hero.isAlive()) return;

    const { x, y } = hero;
    const sand = Effect.create("war3mapImported/SandFall.mdx", x, y);

    const t = TimerUtils.newTimer();
    t.start(1.4, false, () => {
      this.at.setPosition(x, y);
      const ground = this.at.z;
      const boulder = Effect.create(
        "Abilities/Weapons/AncientProtectorMissile/AncientProtectorMissile.mdl",
        x,
        y,
      );
      boulder.scale = 2.5;
      boulder.setPitch(-Math.PI / 2);
      boulder.z = ground + 900;

      let step = 0;
      t.start(0.03, true, () => {
        step++;
        if (step < 20) {
          // Speeding up as it falls
          const f = step / 20;
          boulder.z = ground + 900 - 900 * f * f;
          return;
        }

        TimerUtils.releaseTimer(t);
        sand.destroy();
        // Its impact (Death) at a size that matches the damage radius
        boulder.scale = 1.2;
        boulder.destroy();
        const stomp = Effect.create(
          "Abilities/Spells/Orc/WarStomp/WarStompCaster.mdl",
          x,
          y,
        );
        stomp.scale = 0.8;
        stomp.destroy();

        const target = GameMap.PLAYER_VEHICLES[playerId].unit;
        if (target == null || !target.isAlive()) return;
        const dx = target.x - x;
        const dy = target.y - y;
        if (dx * dx + dy * dy > 160 * 160) return;

        caster.damageTarget(
          target.handle,
          600,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_NORMAL,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
    });
  }
}
