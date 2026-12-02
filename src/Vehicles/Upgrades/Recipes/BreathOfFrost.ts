import { Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { densest, enemiesInRange } from "../../../Utility/Enemies";

export class BreathOfFrost extends WeaponUpgradeRecipe {
  public readonly cooldown = 6;
  public readonly itemTypeId = FourCC("I0AY");
  public readonly merchantItemTypeId = FourCC("I0AZ");
  public readonly recipe: number[] = [];

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly breathAbilityId: number = FourCC("A04Y");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const breathe = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const target = densest(
        enemiesInRange(owner, vehicle.unit.x, vehicle.unit.y, 700),
        250,
      );
      const { x, y } = vehicle.unit;
      const wander = (RandomNumberGenerator.random(0, 359) * Math.PI) / 180;
      const tx = target != null ? target.x : x + 500 * Math.cos(wander);
      const ty = target != null ? target.y : y + 500 * Math.sin(wander);
      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 6);
      dummy.addAbility(this.breathAbilityId);
      dummy.issueOrderAt("breathoffrost", tx, ty);
    };

    this.timers.start(itemId, this.cooldown, breathe);
    breathe();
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
