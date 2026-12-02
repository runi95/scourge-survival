import { Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../../Vehicle";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { Globals } from "../../../../Utility/Globals";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { WeaponTimers } from "../../../../Utility/WeaponTimers";

const MULT = Math.PI / 180;

export class ClusterRockets extends WeaponUpgrade {
  public readonly name = "Cluster Rockets";
  public readonly rarity = VehicleUpgradeRarity.UNCOMMON;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNClusterRockets.blp";
  public readonly cost = 250;
  public readonly cooldown = 5;
  public readonly itemTypeId = FourCC("I00N");
  public readonly description =
    () => `Fires a volley of rockets at a random spot near your hero, hurting and stunning the enemies there.

Damage: |cffffcc004 x 45|r (over 1s)
Stun duration: |cffffcc001s|r
Cooldown: |cffffcc005s|r
Range: |cffffcc00400|r
Area of effect: |cffffcc00300|r
Targets: |cffffcc00air & ground|r
Damage type: |cffffcc00spell|r`;

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly clusterRocketsAbilityId: number = FourCC("A01B");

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
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 4);
      dummy.addAbility(this.clusterRocketsAbilityId);

      const radians = RandomNumberGenerator.random(0, 359) * MULT;
      dummy.issueOrderAt(
        "clusterrockets",
        x + 400 * Math.cos(radians),
        y + 400 * Math.sin(radians),
      );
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
