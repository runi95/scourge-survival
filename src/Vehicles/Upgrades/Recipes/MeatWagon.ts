import { Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { densest, enemiesInRange } from "../../../Utility/Enemies";

const MULT = Math.PI / 180;

export class MeatWagon extends WeaponUpgradeRecipe {
  public readonly cooldown = 6;
  public readonly itemTypeId = FourCC("I0C0");
  public readonly merchantItemTypeId = FourCC("I0C1");
  public readonly recipe: number[] = [];

  private readonly timers = new WeaponTimers();
  private readonly wagonUnitTypeId: number = FourCC("u02G");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const fire = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const target = densest(
        enemiesInRange(owner, vehicle.unit.x, vehicle.unit.y, 800, {
          ground: true,
        }),
        250,
      );
      if (target == null) return;

      const { x, y } = vehicle.unit;
      const side = Math.atan2(target.y - y, target.x - x) + Math.PI / 2;
      for (let i = 0; i < 3; i++) {
        const radians = RandomNumberGenerator.random(0, 359) * MULT;
        const spread = i === 0 ? 0 : RandomNumberGenerator.random(50, 200);
        const tx = target.x + spread * Math.cos(radians);
        const ty = target.y + spread * Math.sin(radians);
        const wx = x + 120 * (i - 1) * Math.cos(side);
        const wy = y + 120 * (i - 1) * Math.sin(side);
        const wagon = Unit.create(
          owner,
          this.wagonUnitTypeId,
          wx,
          wy,
          Math.atan2(ty - wy, tx - wx) / MULT,
        );
        wagon.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1.5);
        wagon.issueOrderAt("attackground", tx, ty);
      }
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
