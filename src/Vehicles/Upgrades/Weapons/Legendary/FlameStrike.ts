import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../../Utility/Globals";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { Group } from "../../../../Utility/Group";
import { Race } from "../../../../Game/Race";

const MULT = Math.PI / 180;

// On purchase and every 10 seconds a dummy at the hero casts Flame Strike
// (A02V) on the enemy ground unit within 700 with the most enemy ground
// units within 200 of it, or a random spot within 700 when there is none:
// 55 every 0.33 s for 2.67 s (at most 200 a pulse, shared by everything in
// it), then 30 a second till 4 s, to enemy ground units within 200
export class FlameStrike extends WeaponUpgrade {
  public readonly name = "Flame Strike";
  public readonly rarity = VehicleUpgradeRarity.LEGENDARY;
  public readonly race = Race.HUMAN;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNWallOfFire.blp";
  public readonly cost = 500;
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I035");
  public readonly description = (
    _level: number,
  ) => `Calls down a pillar of fire every 10 seconds on the largest group of enemy ground units near your hero. The ground keeps burning for a moment after.

Damage: |cffffcc0055 every 0.33s for 2.67s, then 30 per second|r
Maximum damage: |cffffcc00200 every 0.33s, shared by the enemies in it|r
Cooldown: |cffffcc0010s|r
Range: |cffffcc00700|r
Area of effect: |cffffcc00200|r
Duration: |cffffcc004s|r
Targets: |cffffcc00ground only!|r
Damage type: |cffffcc00spell|r`;

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitTypeId: number = FourCC("u000");
  private readonly flameStrikeAbilityId: number = FourCC("A02V");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const strike = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const { x, y } = vehicle.unit;
      let targetX: number;
      let targetY: number;
      const target = this.largestGroup(vehicle.unit, owner);
      if (target != null) {
        targetX = target.x;
        targetY = target.y;
      } else {
        const radians = RandomNumberGenerator.random(0, 359) * MULT;
        const distance = RandomNumberGenerator.random(0, 700);
        targetX = x + distance * Math.cos(radians);
        targetY = y + distance * Math.sin(radians);
      }

      const dummy = Unit.create(owner, this.dummyUnitTypeId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 8);
      dummy.addAbility(this.flameStrikeAbilityId);
      dummy.issueOrderAt("flamestrike", targetX, targetY);
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, strike);
    strike();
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

  private largestGroup(source: Unit, owner: MapPlayer): Unit | undefined {
    const candidates: Unit[] = [];
    const grp = Group.fromRange(700, source.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      candidates.push(u);
    });
    grp.destroy();

    let best: Unit | undefined;
    let bestCount = 0;
    for (const candidate of candidates) {
      let count = 0;
      for (const other of candidates) {
        const distance = Math.sqrt(
          Math.pow(other.x - candidate.x, 2) +
            Math.pow(other.y - candidate.y, 2),
        );
        if (distance <= 200) count++;
      }

      if (count > bestCount) {
        best = candidate;
        bestCount = count;
      }
    }

    return best;
  }
}
