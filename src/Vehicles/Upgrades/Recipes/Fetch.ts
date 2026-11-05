import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

const enum Errand {
  AT_HEEL,
  JAVELIN_FLYING,
  FETCHING,
  BRINGING_BACK,
}

interface Wolf {
  unit: Unit;
  // Which side of the hero it heels on
  degrees: number;
  errand: Errand;
  target: Unit | undefined;
  javelin: Effect | undefined;
  // Seconds until it gets its breath back
  rest: number;
  x: number;
  y: number;
  // Bitten this way, there or back
  bitten: Set<Unit>;
}

interface Kennel {
  wolves: Wolf[];
  timer: Timer;
}

// 2 wolves (n021) heel at the hero. A second after one brings its javelin home
// it is thrown at the nearest enemy within 800 that no other javelin is on its
// way to (1200 a second, 30). The wolf runs there and back (900 a second) and
// bites every enemy ground unit within 110 once each way for 25
export class Fetch extends WeaponUpgradeRecipe {
  public readonly cooldown = 1;
  public readonly itemTypeId = FourCC("I086");
  public readonly merchantItemTypeId = FourCC("I087");
  public readonly recipe: number[] = [FourCC("I02M"), FourCC("I05I")];

  private readonly kennels = new Map<number, Kennel>();
  private readonly wolfUnitId: number = FourCC("n021");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const hero = vehicle.unit;
    const wolves: Wolf[] = [];
    for (const degrees of [120, 240]) {
      const { x, y } = this.heel(hero, degrees);
      Effect.create(
        "Abilities/Spells/Orc/FeralSpirit/feralspirittarget.mdl",
        x,
        y,
      ).destroy();
      wolves.push({
        unit: Unit.create(owner, this.wolfUnitId, x, y),
        degrees,
        errand: Errand.AT_HEEL,
        target: undefined,
        javelin: undefined,
        rest: 0,
        x,
        y,
        bitten: new Set<Unit>(),
      });
    }

    const timer = TimerUtils.newTimer();
    this.kennels.set(itemId, { wolves, timer });
    timer.start(0.05, true, () => {
      for (const wolf of wolves) {
        this.step(vehicle.unit, owner, wolf, wolves, weaponIndex);
      }
    });
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const kennel = this.kennels.get(itemId);
    this.kennels.delete(itemId);
    if (kennel == null) return;
    TimerUtils.releaseTimer(kennel.timer);
    for (const wolf of kennel.wolves) {
      if (wolf.javelin != null) wolf.javelin.destroy();
      wolf.unit.destroy();
    }
  }

  private heel(hero: Unit, degrees: number) {
    const radians = (hero.facing + degrees) * MULT;
    return {
      x: hero.x + 120 * Math.cos(radians),
      y: hero.y + 120 * Math.sin(radians),
    };
  }

  private step(
    hero: Unit,
    owner: MapPlayer,
    wolf: Wolf,
    wolves: Wolf[],
    weaponIndex: number,
  ) {
    switch (wolf.errand) {
      case Errand.AT_HEEL: {
        const { x, y } = this.heel(hero, wolf.degrees);
        this.runTo(wolf, x, y, 45);
        wolf.rest -= 0.05;
        if (wolf.rest > 0) return;
        const target = this.nearest(hero, owner, wolves);
        if (target == null) return;
        hero.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
        wolf.errand = Errand.JAVELIN_FLYING;
        wolf.target = target;
        wolf.javelin = Effect.create(
          "Abilities/Weapons/huntermissile/huntermissile.mdl",
          hero.x,
          hero.y,
        );
        wolf.javelin.z = 90;
        return;
      }
      case Errand.JAVELIN_FLYING: {
        const { javelin, target } = wolf;
        const dx = target.x - javelin.x;
        const dy = target.y - javelin.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > 60) {
          javelin.x += (60 * dx) / d;
          javelin.y += (60 * dy) / d;
          javelin.setYaw(Atan2(dy, dx));
          return;
        }
        wolf.x = target.x;
        wolf.y = target.y;
        // Its death is the hit
        javelin.destroy();
        wolf.javelin = undefined;
        if (target.isAlive()) {
          hero.damageTarget(
            target.handle,
            30,
            false,
            false,
            ATTACK_TYPE_PIERCE,
            DAMAGE_TYPE_NORMAL,
            WEAPON_TYPE_WHOKNOWS,
          );
        }
        wolf.errand = Errand.FETCHING;
        wolf.target = undefined;
        wolf.bitten.clear();
        wolf.unit.setAnimation("walk");
        return;
      }
      case Errand.FETCHING: {
        this.bite(hero, owner, wolf);
        if (!this.runTo(wolf, wolf.x, wolf.y, 45)) return;
        wolf.errand = Errand.BRINGING_BACK;
        wolf.bitten.clear();
        return;
      }
      case Errand.BRINGING_BACK: {
        this.bite(hero, owner, wolf);
        const { x, y } = this.heel(hero, wolf.degrees);
        if (!this.runTo(wolf, x, y, 45)) return;
        wolf.errand = Errand.AT_HEEL;
        wolf.rest = 1;
        wolf.unit.setAnimation("stand");
      }
    }
  }

  // Returns whether it got there
  private runTo(wolf: Wolf, x: number, y: number, speed: number): boolean {
    const { unit } = wolf;
    const dx = x - unit.x;
    const dy = y - unit.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d <= speed) {
      unit.x = x;
      unit.y = y;
      return true;
    }
    unit.x += (speed * dx) / d;
    unit.y += (speed * dy) / d;
    BlzSetUnitFacingEx(unit.handle, Atan2(dy, dx) * bj_RADTODEG);
    return false;
  }

  private nearest(
    hero: Unit,
    owner: MapPlayer,
    wolves: Wolf[],
  ): Unit | undefined {
    let target: Unit | undefined;
    let nearest = 0;
    const grp = Group.fromRange(800, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (wolves.some((w) => w.target === u)) return;

      const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
      if (target == null || d < nearest) {
        target = u;
        nearest = d;
      }
    });
    grp.destroy();
    return target;
  }

  private bite(hero: Unit, owner: MapPlayer, wolf: Wolf) {
    const at = Point.create(wolf.unit.x, wolf.unit.y);
    const grp = Group.fromRange(110, at);
    grp.for((u) => {
      if (wolf.bitten.has(u)) return;
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      wolf.bitten.add(u);
      hero.damageTarget(
        u.handle,
        25,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_NORMAL,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
    grp.destroy();
    at.destroy();
  }
}
