import { Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { Globals } from "../../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { Race } from "../../../../Game/Race";
import { WeaponTimers } from "../../../../Utility/WeaponTimers";
import { enemiesInRange } from "../../../../Utility/Enemies";

export class Demolisher extends WeaponUpgrade {
  public readonly rarity = VehicleUpgradeRarity.COMMON;
  public readonly race = Race.ORC;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNDemolisher.blp";
  public readonly cost = 150;
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I05F");
  public readonly description =
    () => `Lobs a boulder at a random nearby enemy ground unit, hurting every enemy ground unit where it lands.

Damage: |cffffcc0059 - 60|r
Cooldown: |cffffcc003s|r
Range: |cffffcc00800|r
Area of effect: |cffffcc00150|r
Targets: |cffffcc00ground only!|r
Damage type: |cffffcc00siege|r`;

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u01P");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const fire = () => {
      const enemies = enemiesInRange(
        owner,
        vehicle.unit.x,
        vehicle.unit.y,
        800,
        { ground: true },
      );

      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      if (enemies.length === 0) return;

      const { x, y } = vehicle.unit;
      const target =
        enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1.5);
      dummy.issueTargetOrder("attack", target);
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
