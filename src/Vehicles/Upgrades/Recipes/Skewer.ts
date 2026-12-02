import { Effect, Item, MapPlayer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { StunUtils } from "../../../Utility/StunUtils";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { enemiesInRange } from "../../../Utility/Enemies";

export class Skewer extends WeaponUpgradeRecipe {
  public readonly cooldown = 6;
  public readonly itemTypeId = FourCC("I082");
  public readonly merchantItemTypeId = FourCC("I083");
  public readonly recipe: number[] = [FourCC("I02M"), FourCC("I05F")];

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly boltAbilityId: number = FourCC("A05J");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const fire = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const enemies = enemiesInRange(owner, hero.x, hero.y, 1100);
      if (enemies.length === 0) return;

      const { x, y } = hero;
      let best: Unit[] = [];
      let bestRadians = 0;
      for (const aim of enemies) {
        const radians = Atan2(aim.y - y, aim.x - x);
        const ca = Math.cos(radians);
        const sa = Math.sin(radians);
        const line: Unit[] = [];
        for (const u of enemies) {
          const along = (u.x - x) * ca + (u.y - y) * sa;
          const across = -(u.x - x) * sa + (u.y - y) * ca;
          if (along < 0 || along > 1100) continue;
          if (across < -100 || across > 100) continue;
          line.push(u);
        }
        if (line.length > best.length) {
          best = line;
          bestRadians = radians;
        }
      }

      const ca = Math.cos(bestRadians);
      const sa = Math.sin(bestRadians);
      let last = best[0];
      let lastAlong = 0;
      for (const u of best) {
        const along = (u.x - x) * ca + (u.y - y) * sa;
        if (along > lastAlong) {
          last = u;
          lastAlong = along;
        }
      }

      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
      dummy.addAbility(this.boltAbilityId);
      dummy.issueOrderAt("shockwave", x + 400 * ca, y + 400 * sa);

      const pin = TimerUtils.newTimer();
      pin.start(lastAlong / 1500, false, () => {
        TimerUtils.releaseTimer(pin);
        if (!last.isAlive()) return;
        Effect.createAttachment(
          "Abilities/Weapons/BallistaMissile/BallistaMissileTarget.mdl",
          last,
          "chest",
        ).destroy();
        StunUtils.stunUnit(last.handle, 1.5);
      });
    };

    this.timers.start(itemId, this.cooldown, fire);
    fire();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    this.timers.release(itemId);
  }
}
