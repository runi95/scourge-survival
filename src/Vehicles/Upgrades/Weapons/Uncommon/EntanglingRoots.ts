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

export class EntanglingRoots extends WeaponUpgrade {
  public readonly name = "Entangling Roots";
  public readonly rarity = VehicleUpgradeRarity.UNCOMMON;
  public readonly race = Race.NIGHT_ELF;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNEntanglingRoots.blp";
  public readonly cost = 200;
  public readonly cooldown = 8;
  public readonly itemTypeId = FourCC("I05P");
  public readonly description =
    () => `Roots a random nearby enemy ground unit in place, hurting it over time.

Damage: |cffffcc00125 per second|r
Cooldown: |cffffcc008s|r
Range: |cffffcc00600|r
Duration: |cffffcc002s|r
Targets: |cffffcc00ground only!|r
Damage type: |cffffcc00spell|r`;

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly abilityId: number = FourCC("A046");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const entangle = () => {
      const enemies = enemiesInRange(
        owner,
        vehicle.unit.x,
        vehicle.unit.y,
        600,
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
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 4);
      dummy.addAbility(this.abilityId);
      dummy.issueTargetOrder("entanglingroots", target);
    };

    this.timers.start(itemId, this.cooldown, entangle);
    entangle();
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
