import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Belt {
  factory: Unit | undefined;
  rope: lightning | undefined;
  knives: Effect[];
  // How far along the belt the knives have run, 0 to 1
  run: number;
  timers: Timer[];
}

// Every 20 seconds a factory (n000: 500 life) on walkable ground 200 beyond the
// enemy within 900 of the hero with the most enemies within 300 of it (or 400
// from the hero). While the hero is within 1200 of it a belt runs from it
// through the hero and 300 on: every 0.25 s, 30 to every enemy unit within 75
// of that line
export class Bandsaw extends WeaponUpgradeRecipe {
  public readonly cooldown = 20;
  public readonly itemTypeId = FourCC("I0D2");
  public readonly merchantItemTypeId = FourCC("I0D3");
  public readonly recipe: number[] = [FourCC("I00O"), FourCC("I05R")];

  private readonly belts = new Map<number, Belt>();
  private readonly factoryUnitId: number = FourCC("n000");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const belt: Belt = {
      factory: undefined,
      rope: undefined,
      knives: [],
      run: 0,
      timers: [],
    };
    this.belts.set(itemId, belt);

    const build = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      if (belt.factory != null && belt.factory.isAlive()) belt.factory.kill();
      const { degrees, distance } = this.aim(hero, owner);
      let x = hero.x;
      let y = hero.y;
      for (let i = 0; i < 12; i++) {
        const radians = (degrees + 30 * i) * MULT;
        x = hero.x + distance * Math.cos(radians);
        y = hero.y + distance * Math.sin(radians);
        if (!IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)) break;
      }
      belt.factory = Unit.create(owner, this.factoryUnitId, x, y, 270);
    };
    build();
    const builds = TimerUtils.newTimer();
    builds.start(this.cooldown, true, build);

    const runs = TimerUtils.newTimer();
    runs.start(0.05, true, () => this.runBelt(vehicle.unit, belt));

    const cuts = TimerUtils.newTimer();
    cuts.start(0.25, true, () => this.cut(vehicle.unit, owner, belt));
    belt.timers.push(builds, runs, cuts);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const belt = this.belts.get(itemId);
    this.belts.delete(itemId);
    if (belt == null) return;
    for (const t of belt.timers) TimerUtils.releaseTimer(t);
    this.stop(belt);
    if (belt.factory != null && belt.factory.isAlive()) belt.factory.kill();
  }

  private aim(hero: Unit, owner: MapPlayer) {
    const enemies: Unit[] = [];
    const grp = Group.fromRange(900, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();
    let center: Unit | undefined;
    let most = 0;
    for (const u of enemies) {
      let around = 0;
      for (const v of enemies) {
        if ((v.x - u.x) ** 2 + (v.y - u.y) ** 2 <= 300 * 300) around++;
      }
      if (around > most) {
        center = u;
        most = around;
      }
    }
    if (center == null) {
      return { degrees: RandomNumberGenerator.random(0, 359), distance: 400 };
    }
    return {
      degrees: Atan2(center.y - hero.y, center.x - hero.x) / MULT,
      distance:
        200 + Math.sqrt((center.x - hero.x) ** 2 + (center.y - hero.y) ** 2),
    };
  }

  private running(hero: Unit, belt: Belt): boolean {
    const { factory } = belt;
    if (factory == null || !factory.isAlive()) return false;
    return (factory.x - hero.x) ** 2 + (factory.y - hero.y) ** 2 <= 1200 * 1200;
  }

  private stop(belt: Belt) {
    if (belt.rope != null) DestroyLightning(belt.rope);
    belt.rope = undefined;
    for (const knife of belt.knives) knife.destroy();
    belt.knives.length = 0;
  }

  private runBelt(hero: Unit, belt: Belt) {
    if (!this.running(hero, belt)) {
      this.stop(belt);
      return;
    }
    const { factory } = belt;
    // The far end, 300 past the hero
    const heading = Atan2(hero.y - factory.y, hero.x - factory.x);
    const ex = hero.x + 300 * Math.cos(heading);
    const ey = hero.y + 300 * Math.sin(heading);
    if (belt.rope == null) {
      belt.rope = AddLightningEx(
        "LEAS",
        false,
        factory.x,
        factory.y,
        70,
        ex,
        ey,
        70,
      );
      for (let i = 0; i < 6; i++) {
        const knife = Effect.create(
          "Abilities/Spells/NightElf/FanOfKnives/FanOfKnivesMissile.mdl",
          factory.x,
          factory.y,
        );
        knife.z = 70;
        belt.knives.push(knife);
      }
    } else {
      MoveLightningEx(belt.rope, false, factory.x, factory.y, 70, ex, ey, 70);
    }

    // Once along it a second
    belt.run = (belt.run + 0.05) % 1;
    belt.knives.forEach((knife, i) => {
      const f = (belt.run + i / 6) % 1;
      knife.x = factory.x + f * (ex - factory.x);
      knife.y = factory.y + f * (ey - factory.y);
      knife.setYaw(heading);
    });
  }

  private cut(hero: Unit, owner: MapPlayer, belt: Belt) {
    if (!this.running(hero, belt)) return;
    const { factory } = belt;
    const dx = hero.x - factory.x;
    const dy = hero.y - factory.y;
    const distance = Math.sqrt(dx * dx + dy * dy);
    if (distance < 1) return;
    const length = distance + 300;
    const ca = dx / distance;
    const sa = dy / distance;
    const grp = Group.fromRange(length + 100, factory.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      const along = (u.x - factory.x) * ca + (u.y - factory.y) * sa;
      const across = -(u.x - factory.x) * sa + (u.y - factory.y) * ca;
      if (along < 0 || along > length) return;
      if (across < -75 || across > 75) return;

      hero.damageTarget(
        u.handle,
        30,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_NORMAL,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
    grp.destroy();
  }
}
