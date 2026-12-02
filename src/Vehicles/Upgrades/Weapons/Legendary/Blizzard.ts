import { Item, MapPlayer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { Globals } from "../../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { SpellWaves } from "../../../../Utility/SpellWaves";
import { Race } from "../../../../Game/Race";
import { WeaponTimers } from "../../../../Utility/WeaponTimers";
import { enemiesInRange } from "../../../../Utility/Enemies";

export class Blizzard extends WeaponUpgrade {
  public readonly rarity = VehicleUpgradeRarity.LEGENDARY;
  public readonly race = Race.HUMAN;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNBlizzard.blp";
  public readonly cost = 500;
  public readonly cooldown = 13;
  public readonly itemTypeId = FourCC("I05E");
  public readonly description =
    () => `Calls down waves of ice shards on a random nearby enemy, hurting every enemy around it.

Damage: |cffffcc00150|r (per wave)
Waves: |cffffcc003|r
Cooldown: |cffffcc0013s|r
Range: |cffffcc00800|r
Area of effect: |cffffcc00200|r
Targets: |cffffcc00air & ground|r
Damage type: |cffffcc00spell|r`;

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly abilityId: number = FourCC("A041");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const blizzard = () => {
      const enemies = enemiesInRange(
        owner,
        vehicle.unit.x,
        vehicle.unit.y,
        800,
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
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 8);
      dummy.addAbility(this.abilityId);
      SpellWaves.cast(dummy, OrderId.Blizzard, target.x, target.y, {
        count: 3,
        every: 1,
        damage: 150,
        radius: 200,
        air: true,
        ground: true,
      });
    };

    this.timers.start(itemId, this.cooldown, blizzard);
    blizzard();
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
