import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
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
  unit: Unit;
  degrees: number;
  step: number;
  javelins: Javelin[];
  spin: Timer;
}

// Every 10 seconds a Whirligig (n020) on walkable ground 200 from the hero.
// 0.5 s later it springs 150 up and spins 3 rounds of 2 s (180 degrees a
// second), every 0.1 seconds throwing a javelin out of both arms: 1200 a
// second for 840, 25 to every enemy within 70 of its line. Then it drops and
// folds up
export class Whirligig extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I03P");
  public readonly merchantItemTypeId = FourCC("I03Q");
  public readonly recipe: number[] = [FourCC("I02M"), FourCC("I00O")];

  private readonly timers = new Map<number, Timer>();
  private readonly mills = new Set<Mill>();
  private readonly millUnitId: number = FourCC("n020");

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
      const unit = Unit.create(owner, this.millUnitId, x, y, start);
      this.spin(hero, owner, unit, start);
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

  private spin(hero: Unit, owner: MapPlayer, unit: Unit, degrees: number) {
    const mill: Mill = {
      unit,
      degrees,
      step: 0,
      javelins: [],
      spin: TimerUtils.newTimer(),
    };
    this.mills.add(mill);
    mill.spin.start(0.05, true, () => {
      if (unit.isAlive()) {
        mill.step++;
        // Sprung up after 0.5 s, 3 rounds of 40 steps, then down again
        if (mill.step === 10) unit.setflyHeight(150, 600);
        if (mill.step > 15 && mill.step <= 135) {
          mill.degrees = (mill.degrees + 9) % 360;
          BlzSetUnitFacingEx(unit.handle, mill.degrees);
          if (mill.step % 2 === 0) this.throwBoth(mill, owner);
        }
        if (mill.step === 135) unit.setflyHeight(0, 600);
        if (mill.step === 145) unit.kill();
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
      if (unit.isAlive() || mill.javelins.length > 0) return;
      TimerUtils.releaseTimer(mill.spin);
      this.mills.delete(mill);
    });
  }

  private throwBoth(mill: Mill, owner: MapPlayer) {
    const { x, y } = mill.unit;
    const enemies: Unit[] = [];
    const grp = Group.fromRange(840, mill.unit.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();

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
