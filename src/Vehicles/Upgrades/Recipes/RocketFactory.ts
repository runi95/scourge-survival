import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

export class RocketFactory extends WeaponUpgradeRecipe {
  public readonly cooldown = 0.5;
  public readonly itemTypeId = FourCC("I029");
  public readonly merchantItemTypeId = FourCC("I028");
  public readonly recipe: number[] = [FourCC("I00O"), FourCC("I000")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u00T");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);

    // Seconds until the next charge (the first tick, at once, counts too: a
    // charge every 2 s as before)
    let recharge = 2;
    const tick = () => {
      const { charges } = item;
      if (charges > 0) {
        let hasTarget = false;
        const grp = Group.fromRange(600, vehicle.unit.point);
        grp.for((u) => {
          if (hasTarget) return;
          if (!u.isAlive()) return;
          if (!u.isEnemy(owner)) return;
          if (!u.isVisible(owner)) return;
          hasTarget = true;
        });

        if (hasTarget) {
          const { x, y } = vehicle.unit;
          const dummy = Unit.create(owner, this.dummyUnitId, x, y);
          dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
          vehicle.unit.startAbilityCooldown(
            weaponDummyAbilityIds[weaponIndex],
            this.cooldown,
          );
          item.charges = charges - 1;
        }
      }

      if (recharge <= 0) {
        recharge += 2;
        if (charges < 30) {
          item.charges = charges + 1;
        }
      }
      recharge -= this.cooldown;
    };
    t.start(this.cooldown, true, tick);
    tick();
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
}
