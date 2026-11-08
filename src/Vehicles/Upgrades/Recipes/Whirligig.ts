import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Javelin {
  effect: Effect;
  dx: number;
  dy: number;
  step: number;
  // Who it passes through, and at which step
  hits: { unit: Unit; step: number }[];
}

interface Mill {
  effect: Effect;
  x: number;
  y: number;
  degrees: number;
  step: number;
  // Gone once its 3 rounds are over; its javelins still fly on
  done: boolean;
  javelins: Javelin[];
  spin: Timer;
}

// Every 10 seconds a Whirligig (a Shredder effect, its animation at double
// speed) on walkable ground 200 from the hero. 0.5 s later it springs 150 up
// and spins 3 rounds of 2 s (180 degrees a second), every 0.1 seconds
// throwing a javelin out of both arms: 1200 a second for 840, 25 to every
// enemy within 70 of its line. Then it drops and is gone
export class Whirligig extends WeaponUpgradeRecipe {
  // The Shredder's animation, as ConvertAnimType's number (4 is stand). The
  // debug command -whirlanim <n> changes it while testing which number is
  // its Stand 4
  private static animType = 4;
  private static readonly MILLS = new Set<Mill>();

  public static setAnimType(animType: number): void {
    Whirligig.animType = animType;
    for (const mill of Whirligig.MILLS) {
      if (!mill.done) Whirligig.animate(mill.effect);
    }
  }

  private static animate(effect: Effect): void {
    effect.playWithTimeScale(ConvertAnimType(Whirligig.animType), 2);
  }

  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I03P");
  public readonly merchantItemTypeId = FourCC("I03Q");
  public readonly recipe: number[] = [FourCC("I02M"), FourCC("I00O")];

  private readonly timers = new Map<number, Timer>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const build = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const start = RandomNumberGenerator.random(0, 359);
      let x = hero.x;
      let y = hero.y;
      for (let i = 0; i < 12; i++) {
        const radians = (start + 30 * i) * MULT;
        x = hero.x + 200 * Math.cos(radians);
        y = hero.y + 200 * Math.sin(radians);
        if (!IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)) break;
      }
      const effect = Effect.create(
        "Units/Creeps/IronGolem/IronGolem.mdl",
        x,
        y,
      );
      effect.setYaw(start * MULT);
      Whirligig.animate(effect);
      this.spin(hero, owner, effect, x, y, start);
    };
    build();
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, build);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const t = this.timers.get(itemId);
    this.timers.delete(itemId);
    TimerUtils.releaseTimer(t);
  }

  private spin(
    hero: Unit,
    owner: MapPlayer,
    effect: Effect,
    x: number,
    y: number,
    degrees: number,
  ) {
    const mill: Mill = {
      effect,
      x,
      y,
      degrees,
      step: 0,
      done: false,
      javelins: [],
      spin: TimerUtils.newTimer(),
    };
    Whirligig.MILLS.add(mill);
    mill.spin.start(0.05, true, () => {
      if (!mill.done) {
        mill.step++;
        // Sprung up 150 after 0.5 s, 3 rounds of 40 steps, then down again
        if (mill.step > 10 && mill.step <= 15) {
          effect.setHeight(30 * (mill.step - 10));
        }
        if (mill.step > 15 && mill.step <= 135) {
          mill.degrees = (mill.degrees + 9) % 360;
          effect.setYaw(mill.degrees * MULT);
          if (mill.step % 2 === 0) this.throwBoth(mill, owner);
        }
        if (mill.step > 135 && mill.step <= 140) {
          effect.setHeight(30 * (140 - mill.step));
        }
        if (mill.step === 145) {
          mill.done = true;
          // Gone without its death and its sound
          effect.setAlpha(0);
          effect.setTimeScale(0);
          effect.destroy();
        }
      }
      for (let i = mill.javelins.length - 1; i >= 0; i--) {
        const javelin = mill.javelins[i];
        javelin.step++;
        javelin.effect.x += javelin.dx;
        javelin.effect.y += javelin.dy;
        for (let j = javelin.hits.length - 1; j >= 0; j--) {
          const hit = javelin.hits[j];
          if (hit.step > javelin.step) continue;
          javelin.hits.splice(j, 1);
          if (!hit.unit.isAlive()) continue;
          hero.damageTarget(
            hit.unit.handle,
            25,
            false,
            false,
            ATTACK_TYPE_PIERCE,
            DAMAGE_TYPE_NORMAL,
            WEAPON_TYPE_WHOKNOWS,
          );
        }
        if (javelin.step < 14) continue;
        // Without the sound of its landing, ten times a second
        javelin.effect.setAlpha(0);
        javelin.effect.setTimeScale(0);
        javelin.effect.destroy();
        mill.javelins.splice(i, 1);
      }
      if (!mill.done || mill.javelins.length > 0) return;
      TimerUtils.releaseTimer(mill.spin);
      Whirligig.MILLS.delete(mill);
    });
  }

  private throwBoth(mill: Mill, owner: MapPlayer) {
    const { x, y } = mill;
    const enemies: Unit[] = [];
    const at = Point.create(x, y);
    const grp = Group.fromRange(840, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();
    at.destroy();

    for (const degrees of [mill.degrees, mill.degrees + 180]) {
      const radians = degrees * MULT;
      const ca = Math.cos(radians);
      const sa = Math.sin(radians);
      const hits: { unit: Unit; step: number }[] = [];
      for (const u of enemies) {
        const along = (u.x - x) * ca + (u.y - y) * sa;
        const across = -(u.x - x) * sa + (u.y - y) * ca;
        if (along < 0) continue;
        if (across < -70 || across > 70) continue;
        hits.push({ unit: u, step: Math.ceil(along / 60) });
      }
      const effect = Effect.create(
        "Abilities/Weapons/huntermissile/huntermissile.mdl",
        x,
        y,
      );
      effect.z = 140;
      effect.setYaw(radians);
      mill.javelins.push({
        effect,
        dx: 60 * ca,
        dy: 60 * sa,
        step: 0,
        hits,
      });
    }
  }
}
