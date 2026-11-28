import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { Globals } from "../../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { Group } from "../../../../Utility/Group";
import { Race } from "../../../../Game/Race";

// Every 1.5 seconds an orb of corruption (u02V: 75, air & ground) at a random
// enemy unit within 600, one not corrupted yet if it can. Its orb (A068, an
// Orb of Corruption) takes 5 armor off every unit it hits for 6 seconds
export class OrbOfCorruption extends WeaponUpgrade {
  public readonly name = "Orb of Corruption";
  public readonly rarity = VehicleUpgradeRarity.RARE;
  public readonly race = Race.UNDEAD;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNOrbOfCorruption.blp";
  public readonly cost = 400;
  public readonly cooldown = 1.5;
  public readonly itemTypeId = FourCC("I0F7");
  public readonly description = (
    level: number,
  ) => `Fires an orb of corruption at a random enemy unit within range, preferring one that isn't corrupted yet. The corruption eats away at its armor, so all your weapons hurt it more.

Damage: |cffffcc0075|r
Armor: |cffffcc00-5 for 6s|r
Cooldown: |cffffcc001.5s|r
Range: |cffffcc00600|r
Targets: |cffffcc00air & ground|r
Damage type: |cffffcc00magic|r`;

  private readonly timers = new Map<number, Timer>();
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
      // Enemies that are not corrupted yet go first
      const fresh: Unit[] = [];
      const corrupted: Unit[] = [];
      const grp = Group.fromRange(600, vehicle.unit.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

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
