import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Battery {
  dump: Unit | undefined;
  shells: number;
  // Seconds until the cannon can fire again
  reload: number;
  timers: Timer[];
}

// Every 30 seconds an Ammo Dump (n01Z: 500 life) with 40 shells on walkable
// ground 200 from the hero. Within 400 of the dump the hero fires one of its
// shells every 0.5 seconds at the nearest enemy unit within 700, otherwise a
// shell of its own every 2 seconds: 45 to every enemy within 150 of where it
// lands. A dump that is destroyed, or still has shells when the next one
// comes, blows up for 10 per shell left to every enemy within 400
export class AmmoDump extends WeaponUpgradeRecipe {
  public readonly cooldown = 30;
  public readonly itemTypeId = FourCC("I01H");
  public readonly merchantItemTypeId = FourCC("I01G");
  public readonly recipe: number[] = [FourCC("I000"), FourCC("I00O")];

  private readonly batteries = new Map<number, Battery>();
  private readonly dumpUnitId: number = FourCC("n01Z");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const battery: Battery = {
      dump: undefined,
      shells: 0,
      reload: 0,
      timers: [],
    };
    this.batteries.set(itemId, battery);

    const drop = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.retire(hero, owner, battery);
      const start = RandomNumberGenerator.random(0, 359);
      let x = hero.x;
      let y = hero.y;
      for (let i = 0; i < 12; i++) {
        const radians = (start + 30 * i) * MULT;
        x = hero.x + 200 * Math.cos(radians);
        y = hero.y + 200 * Math.sin(radians);
        if (!IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)) break;
      }
      battery.dump = Unit.create(owner, this.dumpUnitId, x, y, 270);
      battery.shells = 40;
    };
    drop();
    const dumps = TimerUtils.newTimer();
    dumps.start(this.cooldown, true, drop);

    const cannon = TimerUtils.newTimer();
    cannon.start(0.25, true, () => {
      const hero = vehicle.unit;
      // Destroyed by the enemies
      if (battery.dump != null && !battery.dump.isAlive()) {
        this.retire(hero, owner, battery);
      }
      battery.reload -= 0.25;
      if (battery.reload > 0) return;
      const target = this.nearest(hero, owner);
      if (target == null) return;

      const { dump } = battery;
      const near =
        dump != null &&
        (dump.x - hero.x) ** 2 + (dump.y - hero.y) ** 2 <= 400 * 400;
      battery.reload = near ? 0.5 : 2;
      this.fire(hero, owner, target);
      if (!near) return;

      battery.shells--;
      if (battery.shells > 0) return;
      // The goblins carry off an empty dump
      battery.dump = undefined;
      dump.show = false;
      dump.kill();
    });
    battery.timers.push(dumps, cannon);
  }

  public onDrop(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const battery = this.batteries.get(itemId);
    this.batteries.delete(itemId);
    if (battery == null) return;
    for (const t of battery.timers) TimerUtils.releaseTimer(t);
    this.retire(vehicle.unit, owner, battery);
  }

  // A dump with shells left goes up where it stands
  private retire(hero: Unit, owner: MapPlayer, battery: Battery) {
    const { dump, shells } = battery;
    battery.dump = undefined;
    if (dump == null) return;
    const damage = 10 * shells;
    if (dump.isAlive()) dump.kill();
    Effect.create(
      "Objects/Spawnmodels/Other/NeutralBuildingExplosion/NeutralBuildingExplosion.mdl",
      dump.x,
      dump.y,
    ).destroy();
    const at = Point.create(dump.x, dump.y);
    const grp = Group.fromRange(400, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      hero.damageTarget(
        u.handle,
        damage,
        false,
        false,
        ATTACK_TYPE_SIEGE,
        DAMAGE_TYPE_NORMAL,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
    grp.destroy();
    at.destroy();
  }

  private nearest(hero: Unit, owner: MapPlayer): Unit | undefined {
    let target: Unit | undefined;
    let nearest = 0;
    const grp = Group.fromRange(700, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
      if (target == null || d < nearest) {
        target = u;
        nearest = d;
      }
    });
    grp.destroy();
    return target;
  }

  // An arcing shell from the hero to where the target stands now
  private fire(hero: Unit, owner: MapPlayer, target: Unit) {
    const sx = hero.x;
    const sy = hero.y;
    const tx = target.x;
    const ty = target.y;
    const dist = Math.sqrt((tx - sx) * (tx - sx) + (ty - sy) * (ty - sy));
    // 1200 a second, at least 0.2 s
    const steps = Math.max(4, Math.ceil(dist / 60));
    const missile = Effect.create(
      "Abilities/Weapons/Mortar/MortarMissile.mdl",
      sx,
      sy,
    );
    missile.setYaw(Atan2(ty - sy, tx - sx));
    let step = 0;

    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      step++;
      const f = step / steps;
      missile.x = sx + (tx - sx) * f;
      missile.y = sy + (ty - sy) * f;
      missile.z = 100 + 4 * Math.max(200, dist * 0.3) * f * (1 - f);
      if (step < steps) return;

      TimerUtils.releaseTimer(t);
      // Its death is the explosion
      missile.destroy();

      const at = Point.create(tx, ty);
      const grp = Group.fromRange(150, at);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        hero.damageTarget(
          u.handle,
          45,
          false,
          false,
          ATTACK_TYPE_SIEGE,
          DAMAGE_TYPE_NORMAL,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();
      at.destroy();
    });
  }
}
