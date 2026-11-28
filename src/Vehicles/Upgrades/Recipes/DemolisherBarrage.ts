import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Barrage {
  // Where the hero stood at the last look, and for how many looks (0.1 s
  // apart) it has stood
  x: number;
  y: number;
  still: number;
  // The ring the boulders are falling on and how far round they are
  radius: number;
  angle: number;
  fallen: number;
  timer: Timer;
}

// Once the hero has stood still for 1 second, the cooldown (and from the
// first look, 0.1 s after the item is picked up, if it has not moved), the
// catapult lobs a boulder every 0.3 s onto a ring around it, going round 60
// degrees at a time. After every lap of 6 the ring is 150 closer to the hero:
// 750, 600, 450, 300, 150, then out at 750 again. A boulder lands 0.4 s after
// it is lobbed and crushes every enemy ground unit within 175 for 80 (siege).
// Moving stops the barrage and starts it over at 750
export class DemolisherBarrage extends WeaponUpgradeRecipe {
  public readonly cooldown = 1;
  public readonly itemTypeId = FourCC("I08M");
  public readonly merchantItemTypeId = FourCC("I08N");
  public readonly recipe: number[] = [FourCC("I05F"), FourCC("I00O")];

  private readonly barrages = new Map<number, Barrage>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const hero = vehicle.unit;
    // Looks the hero must stand still for before the first boulder (looks
    // 0.1 s apart: a boulder's 0.3 s does not divide the cooldown)
    const wait = Math.round(this.cooldown / 0.1);
    const barrage: Barrage = {
      x: hero.x,
      y: hero.y,
      // Counted as having stood still for its cooldown: the first look lobs
      // unless the hero has moved since (a look now would see no movement)
      still: wait - 1,
      radius: 750,
      angle: RandomNumberGenerator.random(0, 359),
      fallen: 0,
      timer: TimerUtils.newTimer(),
    };
    this.barrages.set(itemId, barrage);

    barrage.timer.start(0.1, true, () => {
      const moved = (hero.x - barrage.x) ** 2 + (hero.y - barrage.y) ** 2;
      barrage.x = hero.x;
      barrage.y = hero.y;
      if (moved > 25) {
        // Shown as cooling down until the hero has stood still for a second
        hero.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
        barrage.still = 0;
        barrage.radius = 750;
        barrage.fallen = 0;
        return;
      }
      barrage.still++;
      // The first a cooldown after the hero stopped, then every 0.3 s
      if (barrage.still < wait || (barrage.still - wait) % 3 !== 0) return;

      const radians = (barrage.angle + GetRandomReal(-15, 15)) * MULT;
      this.lob(
        hero,
        owner,
        hero.x + barrage.radius * Math.cos(radians),
        hero.y + barrage.radius * Math.sin(radians),
      );
      barrage.angle += 60;
      barrage.fallen++;
      if (barrage.fallen < 6) return;
      barrage.fallen = 0;
      barrage.angle += 30;
      barrage.radius = barrage.radius <= 150 ? 750 : barrage.radius - 150;
    });
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const barrage = this.barrages.get(itemId);
    this.barrages.delete(itemId);
    if (barrage == null) return;
    TimerUtils.releaseTimer(barrage.timer);
  }

  // A boulder comes down on the spot
  private lob(hero: Unit, owner: MapPlayer, x: number, y: number) {
    const boulder = Effect.create(
      "Abilities/Weapons/DemolisherMissile/DemolisherMissile.mdl",
      x,
      y,
    );
    boulder.scale = 1.3;
    let height = 800;
    boulder.setHeight(height);

    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      height -= 100;
      if (height > 0) {
        boulder.setHeight(height);
        return;
      }
      TimerUtils.releaseTimer(t);
      boulder.destroy();

      const at = Point.create(x, y);
      const grp = Group.fromRange(175, at);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (u.isUnitType(UNIT_TYPE_FLYING)) return;

        hero.damageTarget(
          u.handle,
          80,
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
