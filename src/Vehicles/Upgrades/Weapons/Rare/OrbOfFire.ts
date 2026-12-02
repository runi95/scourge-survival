import { Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../../Utility/Globals";
import { Race } from "../../../../Game/Race";
import { WeaponTimers } from "../../../../Utility/WeaponTimers";

export class OrbOfFire extends WeaponUpgrade {
  public readonly name = "Orb of Fire";
  public readonly rarity = VehicleUpgradeRarity.RARE;
  public readonly race = Race.HUMAN;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNOrbOfFire.blp";
  public readonly cost = 400;
  public readonly cooldown = 2.5;
  public readonly itemTypeId = FourCC("I00V");
  public readonly description =
    () => `Shoots a fireball at a nearby enemy ground unit that also hurts the enemy ground units around it.

Damage: |cffffcc00100|r
Cooldown: |cffffcc002.5s|r
Range: |cffffcc00500|r
Area of effect: |cffffcc00125|r
Targets: |cffffcc00ground only!|r
Damage type: |cffffcc00magic|r`;

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u00N");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const fire = () => {
      const { x, y } = vehicle.unit;
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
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
