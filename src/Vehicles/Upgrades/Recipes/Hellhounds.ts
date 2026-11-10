import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

interface Flames {
  fire: Effect;
  x: number;
  y: number;
  seconds: number;
}

interface Hound {
  unit: Unit;
  // Where it is running to, and whether through an enemy
  x: number;
  y: number;
  hunting: boolean;
  // Where it last left flames
  fx: number;
  fy: number;
}

interface Pack {
  hounds: Hound[];
  flames: Flames[];
  run: Timer;
  burn: Timer;
}

// 2 Hellhounds (o00C: can't be attacked, no attack, 400 speed) for as long as
// the item is held. Each runs at a random enemy ground unit within 700 of the
// hero, through it and 250 beyond, then picks the next. Every 90 it runs it
// leaves flames for 3 s: every enemy ground unit within 110 of any flames
// takes 20 twice a second
export class Hellhounds extends WeaponUpgradeRecipe {
  public readonly cooldown = 0.5;
  public readonly itemTypeId = FourCC("I08G");
  public readonly merchantItemTypeId = FourCC("I08H");
  public readonly recipe: number[] = [FourCC("I05F"), FourCC("I05I")];

  private readonly packs = new Map<number, Pack>();
  private readonly houndUnitId: number = FourCC("o00C");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const pack: Pack = {
      hounds: [],
      flames: [],
      run: TimerUtils.newTimer(),
      burn: TimerUtils.newTimer(),
    };
    this.packs.set(itemId, pack);
    for (const side of [-1, 1]) {
      const x = vehicle.unit.x + side * 100;
      const { y } = vehicle.unit;
      pack.hounds.push({
        unit: Unit.create(owner, this.houndUnitId, x, y),
        x,
        y,
        hunting: false,
        fx: x,
        fy: y,
      });
    }

    pack.run.start(0.1, true, () => {
      const hero = vehicle.unit;
      for (const hound of pack.hounds) {
        const { unit } = hound;
        if ((unit.x - hero.x) ** 2 + (unit.y - hero.y) ** 2 > 1440000) {
          unit.x = hero.x;
          unit.y = hero.y;
          hound.hunting = false;
          hound.x = hero.x;
          hound.y = hero.y;
        }
        if (
          hound.hunting &&
          (unit.x - hound.fx) ** 2 + (unit.y - hound.fy) ** 2 >= 8100
        ) {
          hound.fx = unit.x;
          hound.fy = unit.y;
          pack.flames.push({
            fire: Effect.create(
              "Environment/SmallBuildingFire/SmallBuildingFire1.mdl",
              unit.x,
              unit.y,
            ),
            x: unit.x,
            y: unit.y,
            seconds: 3,
          });
        }
        if ((unit.x - hound.x) ** 2 + (unit.y - hound.y) ** 2 > 3600) continue;

        const prey = this.prey(hero, owner);
        if (prey == null) {
          // Nothing to run down: back to the hero
          hound.hunting = false;
          hound.x = hero.x;
          hound.y = hero.y;
          if ((unit.x - hero.x) ** 2 + (unit.y - hero.y) ** 2 > 40000) {
            unit.issueOrderAt("move", hero.x, hero.y);
          }
          continue;
        }
        const dx = prey.x - unit.x;
        const dy = prey.y - unit.y;
        const d = Math.max(1, Math.sqrt(dx * dx + dy * dy));
        hound.hunting = true;
        hound.x = prey.x + (250 * dx) / d;
        hound.y = prey.y + (250 * dy) / d;
        unit.issueOrderAt("move", hound.x, hound.y);
      }
    });

    pack.burn.start(0.5, true, () => {
      if (pack.flames.length == 0) return;
      const hero = vehicle.unit;
      for (let i = pack.flames.length - 1; i >= 0; i--) {
        const flames = pack.flames[i];
        flames.seconds -= 0.5;
        if (flames.seconds > 0) continue;
        flames.fire.destroy();
        pack.flames.splice(i, 1);
      }

      const grp = Group.fromRange(1500, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (u.isUnitType(UNIT_TYPE_FLYING)) return;

        for (const flames of pack.flames) {
          if ((u.x - flames.x) ** 2 + (u.y - flames.y) ** 2 > 12100) continue;
          hero.damageTarget(
            u.handle,
            20,
            false,
            false,
            ATTACK_TYPE_NORMAL,
            DAMAGE_TYPE_FIRE,
            WEAPON_TYPE_WHOKNOWS,
          );
          return;
        }
      });
      grp.destroy();
    });
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const pack = this.packs.get(itemId);
    this.packs.delete(itemId);
    if (pack == null) return;
    TimerUtils.releaseTimer(pack.run);
    TimerUtils.releaseTimer(pack.burn);
    for (const hound of pack.hounds) hound.unit.destroy();
    for (const flames of pack.flames) flames.fire.destroy();
  }

  private prey(hero: Unit, owner: MapPlayer): Unit | undefined {
    const enemies: Unit[] = [];
    const grp = Group.fromRange(700, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      enemies.push(u);
    });
    grp.destroy();
    if (enemies.length == 0) return undefined;
    return enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
  }
}
