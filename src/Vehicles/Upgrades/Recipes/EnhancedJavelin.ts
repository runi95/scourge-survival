import { Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { enemiesInRange } from "../../../Utility/Enemies";

export class EnhancedJavelin extends WeaponUpgradeRecipe {
  public readonly cooldown = 2;
  public readonly itemTypeId = FourCC("I03L");
  public readonly merchantItemTypeId = FourCC("I03M");
  public readonly recipe: number[] = [FourCC("I02M"), FourCC("I02M")];

  private readonly timers = new WeaponTimers();
  private readonly javelinUnitTypeId: number = FourCC("u013");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const throwJavelin = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const enemies = enemiesInRange(
        owner,
        vehicle.unit.x,
        vehicle.unit.y,
        600,
      );
      if (enemies.length === 0) return;

      const target =
        enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
      const { x, y } = vehicle.unit;
      const javelin = Unit.create(owner, this.javelinUnitTypeId, x, y);
      javelin.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      javelin.issueTargetOrder("attack", target);
    };

    this.timers.start(itemId, this.cooldown, throwJavelin);
    throwJavelin();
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
