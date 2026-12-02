import { Item, MapPlayer, Unit } from "w3ts";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { Group } from "../../../../Utility/Group";
import { Race } from "../../../../Game/Race";
import { WeaponTimers } from "../../../../Utility/WeaponTimers";
import { isTarget } from "../../../../Utility/Enemies";

export class OrbOfVenom extends WeaponUpgrade {
  public readonly name = "Orb of Venom";
  public readonly rarity = VehicleUpgradeRarity.RARE;
  public readonly race = Race.NIGHT_ELF;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNOrbOfVenom.blp";
  public readonly cost = 400;
  public readonly cooldown = 1.5;
  public readonly itemTypeId = FourCC("I0F8");
  public readonly description =
    () => `Fires an orb of venom at a random nearby enemy that isn't poisoned yet. The poison can't kill: it leaves the enemy at 1 life for your other weapons.

Damage: |cffffcc0050|r
Poison: |cffffcc0030 per second|r
Cooldown: |cffffcc001.5s|r
Range: |cffffcc00600|r
Duration: |cffffcc006s|r
Targets: |cffffcc00air & ground|r (poison: not mechanical)
Damage type: |cffffcc00magic|r (orb)`;

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u02W");
  private readonly venomBuffId: number = FourCC("BIpb");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const fire = () => {
      // Enemies not poisoned yet go first; mechanical ones never are
      const fresh: Unit[] = [];
      const poisoned: Unit[] = [];
      const grp = Group.fromRange(600, vehicle.unit.point);
      grp.for((u) => {
        if (!isTarget(u, owner)) return;

        if (
          u.getAbilityLevel(this.venomBuffId) > 0 ||
          u.isUnitType(UNIT_TYPE_MECHANICAL)
        )
          poisoned.push(u);
        else fresh.push(u);
      });
      grp.destroy();

      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const enemies = fresh.length > 0 ? fresh : poisoned;
      if (enemies.length === 0) return;

      const { x, y } = vehicle.unit;
      const target =
        enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.issueTargetOrder("attack", target);

      // Kept 8 s: the poison deals no damage once its source is gone
      const cleanup = TimerUtils.newTimer();
      cleanup.start(8, false, () => {
        dummy.destroy();
        TimerUtils.releaseTimer(cleanup);
      });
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
