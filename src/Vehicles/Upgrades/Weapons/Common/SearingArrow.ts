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

export class SearingArrow extends WeaponUpgrade {
  public readonly name = "Searing Arrow";
  public readonly rarity = VehicleUpgradeRarity.COMMON;
  public readonly race = Race.NIGHT_ELF;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNSearingArrows.blp";
  public readonly cost = 75;
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I04P");
  public readonly description =
    () => `Shoots an arrow at a random nearby enemy. When your hero has the mana, it shoots a searing arrow instead, for double damage.

Damage: |cffffcc0070|r (searing arrow), |cffffcc0035 - 36|r (arrow)
Mana cost: |cffffcc008|r (searing arrow)
Cooldown: |cffffcc003s|r
Range: |cffffcc00600|r
Targets: |cffffcc00air & ground|r
Damage type: |cffffcc00piercing|r`;

  private readonly timers = new WeaponTimers();
  private readonly arrowUnitId: number = FourCC("u01J");
  private readonly searingArrowUnitId: number = FourCC("u01K");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const shoot = () => {
      const enemies = enemiesInRange(
        owner,
        vehicle.unit.x,
        vehicle.unit.y,
        600,
      );

      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      if (enemies.length === 0) return;

      let unitId = this.arrowUnitId;
      if (vehicle.unit.mana >= 8) {
        vehicle.unit.mana -= 8;
        unitId = this.searingArrowUnitId;
      }

      const { x, y } = vehicle.unit;
      const target =
        enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
      const dummy = Unit.create(owner, unitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.issueTargetOrder("attack", target);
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
