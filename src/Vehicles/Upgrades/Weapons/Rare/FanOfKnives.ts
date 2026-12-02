import { Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { Globals } from "../../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Group } from "../../../../Utility/Group";
import { Race } from "../../../../Game/Race";
import { WeaponTimers } from "../../../../Utility/WeaponTimers";
import { isTarget } from "../../../../Utility/Enemies";

export class FanOfKnives extends WeaponUpgrade {
  public readonly name = "Fan of Knives";
  public readonly rarity = VehicleUpgradeRarity.RARE;
  public readonly race = Race.NIGHT_ELF;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNFanOfKnives.blp";
  public readonly cost = 350;
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I05R");
  public readonly description =
    () => `Flings knives at every enemy around your hero.

Damage: |cffffcc00105|r
Cooldown: |cffffcc003s|r
Area of effect: |cffffcc00400|r
Targets: |cffffcc00air & ground|r
Damage type: |cffffcc00spell|r`;

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly fanOfKnivesAbilityId: number = FourCC("A048");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const fling = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      let found = false;
      const grp = Group.fromRange(400, vehicle.unit.point);
      grp.for((u) => {
        if (!isTarget(u, owner, { unseen: true })) return;

        found = true;
      });
      grp.destroy();
      if (!found) return;

      const { x, y } = vehicle.unit;
      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.addAbility(this.fanOfKnivesAbilityId);
      dummy.issueImmediateOrder("fanofknives");
    };

    this.timers.start(itemId, this.cooldown, fling);
    fling();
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
