import { Effect, MapPlayer, Point, Timer, Trigger, Unit } from "w3ts";
import { enemiesInRange } from "../../Utility/Enemies";
import { TimerUtils } from "../../Utility/TimerUtils";

export class WhirlingGlaive {
  private readonly whirlingGlaiveAbilityId = FourCC("A07J");
  private readonly baseDamage = [60, 100, 140];

  constructor() {
    const trig = Trigger.create();
    trig.addAction(() => {
      if (GetSpellAbilityId() !== this.whirlingGlaiveAbilityId) return;

      this.hurl(Unit.fromEvent(), GetSpellTargetX(), GetSpellTargetY());
    });
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_EFFECT);
  }

  // Out at 1100 a second, spinning for a second, then back to the hero
  private hurl(spellbreaker: Unit, targetX: number, targetY: number): void {
    const { owner } = spellbreaker;
    const level = spellbreaker.getAbilityLevel(this.whirlingGlaiveAbilityId);
    const damage =
      this.baseDamage[level - 1] + 0.5 * spellbreaker.getAgility(true);

    let x = spellbreaker.x;
    let y = spellbreaker.y;
    const glaive = Effect.create(
      "Abilities/Weapons/BloodElfSpellThiefMISSILE/BloodElfSpellThiefMISSILE.mdl",
      x,
      y,
    );
    glaive.scale = 3;
    const ground = Point.create(x, y);
    const place = () => {
      ground.setPosition(x, y);
      glaive.setPosition(x, y, ground.z + 70);
    };
    place();

    let cut = new Set<number>();
    let spin = 0;
    let returning = false;
    // A hero that falls leaves the glaive to drop where it is
    let ticks = 320;
    const t = TimerUtils.newTimer();
    t.start(0.03125, true, () => {
      const toX = returning ? spellbreaker.x : targetX;
      const toY = returning ? spellbreaker.y : targetY;
      const left = Math.sqrt((toX - x) ** 2 + (toY - y) ** 2);
      const done = --ticks <= 0 || (returning && !spellbreaker.isAlive());

      if (!returning && left < 1 && spin < 32) {
        // Every quarter of a second while it spins
        if (spin % 8 === 0) this.cutAround(spellbreaker, owner, x, y, damage);
        spin++;
      } else if (!returning && left < 1) {
        returning = true;
        cut = new Set();
      } else {
        const step = Math.min(34.375, left);
        const angle = Math.atan2(toY - y, toX - x);
        x += step * Math.cos(angle);
        y += step * Math.sin(angle);
        place();
        glaive.setYaw(angle);
        this.cutPassing(spellbreaker, owner, x, y, damage, cut);
        if (returning && step >= left - 50) {
          this.drop(t, glaive, ground);
          return;
        }
      }

      if (done) this.drop(t, glaive, ground);
    });
  }

  private cutPassing(
    spellbreaker: Unit,
    owner: MapPlayer,
    x: number,
    y: number,
    damage: number,
    cut: Set<number>,
  ): void {
    for (const u of enemiesInRange(owner, x, y, 120, {
      ground: true,
      unseen: true,
    })) {
      if (cut.has(u.id)) continue;

      cut.add(u.id);
      this.cut(spellbreaker, u, damage);
    }
  }

  private cutAround(
    spellbreaker: Unit,
    owner: MapPlayer,
    x: number,
    y: number,
    damage: number,
  ): void {
    for (const u of enemiesInRange(owner, x, y, 250, {
      ground: true,
      unseen: true,
    })) {
      this.cut(spellbreaker, u, damage);
    }
  }

  private cut(spellbreaker: Unit, u: Unit, damage: number): void {
    spellbreaker.damageTarget(
      u.handle,
      damage,
      false,
      false,
      ATTACK_TYPE_NORMAL,
      DAMAGE_TYPE_NORMAL,
      WEAPON_TYPE_METAL_HEAVY_SLICE,
    );
  }

  private drop(t: Timer, glaive: Effect, ground: Point): void {
    TimerUtils.releaseTimer(t);
    glaive.destroy();
    ground.destroy();
  }
}
