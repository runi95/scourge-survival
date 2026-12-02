import { Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponTimers } from "../../../Utility/WeaponTimers";

const MULT = Math.PI / 180;

export class ImpalingRing extends WeaponUpgradeRecipe {
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I0A6");
  public readonly merchantItemTypeId = FourCC("I0A7");
  public readonly recipe: number[] = [FourCC("I001"), FourCC("I0F7")];

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly impaleAbilityId: number = FourCC("A064");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const ring = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const { x, y } = vehicle.unit;
      const start = RandomNumberGenerator.random(0, 29);
      for (let i = 0; i < 12; i++) {
        const from = (start + i * 30) * MULT;
        const to = (start + i * 30 + 30) * MULT;
        const dummy = Unit.create(
          owner,
          this.dummyUnitId,
          x + 232 * Math.cos(from),
          y + 232 * Math.sin(from),
        );
        dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 4);
        dummy.addAbility(this.impaleAbilityId);
        dummy.issueOrderAt(
          "impale",
          x + 232 * Math.cos(to),
          y + 232 * Math.sin(to),
        );
      }
    };
    this.timers.start(itemId, this.cooldown, ring);
    ring();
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
