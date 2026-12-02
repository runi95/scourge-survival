import { Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { isTarget } from "../../../Utility/Enemies";

export class BlackArrow extends WeaponUpgradeRecipe {
  public readonly cooldown = 2.5;
  public readonly itemTypeId = FourCC("I0AG");
  public readonly merchantItemTypeId = FourCC("I0AH");
  public readonly recipe: number[] = [FourCC("I05J"), FourCC("I05K")];

  private readonly timers = new WeaponTimers();
  // Has Black Arrow (A063, autocast): enemies it kills rise as Dark Minions
  private readonly arrowUnitTypeId: number = FourCC("u02A");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const shoot = () => {
      let target: Unit | undefined;
      const grp = Group.fromRange(600, vehicle.unit.point);
      grp.for((u) => {
        if (!isTarget(u, owner)) return;

        if (target != null && u.life >= target.life) return;
        target = u;
      });
      grp.destroy();

      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      if (target == null) return;

      const { x, y } = vehicle.unit;
      const arrow = Unit.create(owner, this.arrowUnitTypeId, x, y);
      arrow.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      arrow.issueTargetOrder("attack", target);
    };

    this.timers.start(itemId, this.cooldown, shoot);
    shoot();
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
