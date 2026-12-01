import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { Group } from "../../../../Utility/Group";
import { Race } from "../../../../Game/Race";

export class OrbOfVenom extends WeaponUpgrade {
  public readonly name = "Orb of Venom";
  public readonly rarity = VehicleUpgradeRarity.RARE;
  public readonly race = Race.NIGHT_ELF;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNOrbOfVenom.blp";
  public readonly cost = 400;
  public readonly cooldown = 1.5;
  public readonly itemTypeId = FourCC("I0F8");
  public readonly description = (
    level: number,
  ) => `Fires an orb of venom at a random enemy unit within range, preferring one that isn't poisoned yet. The venom keeps eating away at it, but can't kill it: it leaves the enemy at 1 life for your other weapons to finish off. Mechanical units can't be poisoned.

Damage: |cffffcc0050 + 20 per second for 6s|r
Cooldown: |cffffcc001.5s|r
Range: |cffffcc00600|r
Targets: |cffffcc00air & ground|r
Damage type: |cffffcc00magic (orb) + poison|r`;

  private readonly timers = new Map<number, Timer>();
  // Carries a real Orb of Venom (I0F9): the orb only poisons from its own item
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
      // Mechanical units can't be poisoned
      const fresh: Unit[] = [];
      const poisoned: Unit[] = [];
      const grp = Group.fromRange(600, vehicle.unit.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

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

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, fire);
    fire();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const t = this.timers.get(itemId);
    this.timers.delete(itemId);
    TimerUtils.releaseTimer(t);
  }
}
