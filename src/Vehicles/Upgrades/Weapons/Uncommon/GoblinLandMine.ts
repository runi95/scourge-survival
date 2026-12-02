import { Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { Globals } from "../../../../Utility/Globals";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { WeaponTimers } from "../../../../Utility/WeaponTimers";

export class GoblinLandMine extends WeaponUpgrade {
  public readonly name = "Goblin Land Mine";
  public readonly rarity = VehicleUpgradeRarity.UNCOMMON;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNGoblinLandMine.blp";
  public readonly cost = 200;
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I003");
  public readonly description =
    () => `Drops a Goblin Land Mine under your hero. It blows up when an enemy steps on it, hurting every enemy ground unit nearby.

Damage: |cffffcc0070|r (within 100), |cffffcc0025|r (within 300)
Arming time: |cffffcc004s|r
Cooldown: |cffffcc004s|r
Area of effect: |cffffcc00300|r
Duration: |cffffcc00180s|r
Targets: |cffffcc00ground only!|r
Damage type: |cffffcc00spell|r`;

  private readonly timers = new WeaponTimers();
  private readonly landMineUnitTypeId: number = FourCC("n005");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const place = () => {
      const { x, y } = vehicle.unit;
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const dummy = Unit.create(owner, this.landMineUnitTypeId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 180);
    };

    this.timers.start(itemId, this.cooldown, place);
    place();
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
