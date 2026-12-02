import { Item, MapPlayer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { WeaponTimers } from "../../../Utility/WeaponTimers";

export class BoulderBarrage extends WeaponUpgradeRecipe {
  public readonly cooldown = 2;
  public readonly itemTypeId = FourCC("I01I");
  public readonly merchantItemTypeId = FourCC("I01J");
  public readonly recipe: number[] = [FourCC("I00N"), FourCC("I05D")];

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u00P");
  private readonly boulderAbilityId: number = FourCC("A028");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const hurl = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const { x, y } = vehicle.unit;
      const grp: Group = Group.fromRange(700, vehicle.unit.point);

      let bouldersHurled = 0;
      grp.for((u) => {
        if (bouldersHurled >= 4) return;
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;

        bouldersHurled++;
        const dummy = Unit.create(owner, this.dummyUnitId, x, y);
        dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
        dummy.addAbility(this.boulderAbilityId);
        dummy.issueTargetOrder(OrderId.Creepthunderbolt, u);
      });
      grp.destroy();
    };

    this.timers.start(itemId, this.cooldown, hurl);
    hurl();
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
