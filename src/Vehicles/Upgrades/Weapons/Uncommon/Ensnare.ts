import { Item, MapPlayer, Unit } from "w3ts";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { Globals } from "../../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { Race } from "../../../../Game/Race";
import { WeaponTimers } from "../../../../Utility/WeaponTimers";
import { enemiesInRange } from "../../../../Utility/Enemies";

export class Ensnare extends WeaponUpgrade {
  public readonly rarity = VehicleUpgradeRarity.UNCOMMON;
  public readonly race = Race.ORC;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNEnsnare.blp";
  public readonly cost = 200;
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I05G");
  public readonly description =
    () => `Throws a net at a random nearby enemy, hurting it and holding it in place. Flying enemies are pulled to the ground.

Damage: |cffffcc00400|r
Cooldown: |cffffcc0010s|r
Range: |cffffcc00600|r
Duration: |cffffcc002.5s|r
Targets: |cffffcc00air & ground|r
Damage type: |cffffcc00spell|r`;

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly abilityId: number = FourCC("A042");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const ensnare = () => {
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

      const { x, y } = vehicle.unit;
      const target =
        enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
      dummy.addAbility(this.abilityId);
      dummy.issueTargetOrder("ensnare", target);

      // Ensnare's missile speed: damage waits until the net lands
      const flight =
        Math.sqrt((target.x - x) ** 2 + (target.y - y) ** 2) / 1500;
      const hit = TimerUtils.newTimer();
      hit.start(flight, false, () => {
        TimerUtils.releaseTimer(hit);
        if (!target.isAlive()) return;

        dummy.damageTarget(
          target.handle,
          400,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
    };

    this.timers.start(itemId, this.cooldown, ensnare);
    ensnare();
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
