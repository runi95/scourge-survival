import { Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { Globals } from "../../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { Group } from "../../../../Utility/Group";
import { Race } from "../../../../Game/Race";
import { WeaponTimers } from "../../../../Utility/WeaponTimers";
import { isTarget } from "../../../../Utility/Enemies";

export class OrbOfCorruption extends WeaponUpgrade {
  public readonly name = "Orb of Corruption";
  public readonly rarity = VehicleUpgradeRarity.RARE;
  public readonly race = Race.UNDEAD;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNOrbOfCorruption.blp";
  public readonly cost = 400;
  public readonly cooldown = 1.5;
  public readonly itemTypeId = FourCC("I0F7");
  public readonly description =
    () => `Fires an orb of corruption at a random nearby enemy that isn't corrupted yet. The corruption lowers its armor, so all your weapons hurt it more.

Damage: |cffffcc00130|r
Armor: |cffffcc00-5|r
Cooldown: |cffffcc001.5s|r
Range: |cffffcc00600|r
Duration: |cffffcc006s|r
Targets: |cffffcc00air & ground|r
Damage type: |cffffcc00magic|r`;

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u02V");
  private readonly corruptionBuffId: number = FourCC("BIcb");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const fire = () => {
      const fresh: Unit[] = [];
      const corrupted: Unit[] = [];
      const grp = Group.fromRange(600, vehicle.unit.point);
      grp.for((u) => {
        if (!isTarget(u, owner)) return;

        if (u.getAbilityLevel(this.corruptionBuffId) > 0) corrupted.push(u);
        else fresh.push(u);
      });
      grp.destroy();

      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const enemies = fresh.length > 0 ? fresh : corrupted;
      if (enemies.length === 0) return;

      const { x, y } = vehicle.unit;
      const target =
        enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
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
