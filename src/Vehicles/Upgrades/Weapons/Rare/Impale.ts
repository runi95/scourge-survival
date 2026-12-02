import { Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { Globals } from "../../../../Utility/Globals";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Race } from "../../../../Game/Race";
import { WeaponTimers } from "../../../../Utility/WeaponTimers";

const MULT = Math.PI / 180;

export class Impale extends WeaponUpgrade {
  public readonly rarity = VehicleUpgradeRarity.RARE;
  public readonly race = Race.UNDEAD;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNImpale.blp";
  public readonly cost = 300;
  public readonly cooldown = 1.5;
  public readonly itemTypeId = FourCC("I001");
  public readonly description =
    () => `Impales the ground in a random direction, throwing the enemy ground units in the line into the air and stunning them.

Damage: |cffffcc00150|r
Stun duration: |cffffcc003s|r
Cooldown: |cffffcc001.5s|r
Range: |cffffcc00400|r
Targets: |cffffcc00ground only!|r (not mechanical)
Damage type: |cffffcc00spell|r`;

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly impaleAbilityId: number = FourCC("A00A");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const impale = () => {
      const { x, y } = vehicle.unit;
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const randomAngle = RandomNumberGenerator.random(0, 359);
      const radian = randomAngle * MULT;
      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 4);
      dummy.addAbility(this.impaleAbilityId);

      dummy.issueOrderAt(
        "impale",
        x + 200 * Math.cos(radian),
        y + 200 * Math.sin(radian),
      );
    };

    this.timers.start(itemId, this.cooldown, impale);
    impale();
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
