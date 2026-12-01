import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../../Utility/Globals";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { Group } from "../../../../Utility/Group";
import { Race } from "../../../../Game/Race";
import { SpellFlames } from "../../../../Utility/SpellFlames";

const MULT = Math.PI / 180;

export class FlameStrike extends WeaponUpgrade {
  public readonly name = "Flame Strike";
  public readonly rarity = VehicleUpgradeRarity.LEGENDARY;
  public readonly race = Race.HUMAN;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNWallOfFire.blp";
  public readonly cost = 500;
  public readonly cooldown = 14;
  public readonly itemTypeId = FourCC("I035");
  public readonly description = (
    _level: number,
  ) => `Calls down a pillar of fire on the largest group of enemy ground units near your hero. The ground keeps burning for a moment after.

Damage: |cffffcc0045 every 0.33s|r (pillar, 2.67s), |cffffcc0020 per second|r (burning ground)
Damage cap: |cffffcc00200 per hit|r (shared by the enemies in it)
Cooldown: |cffffcc0014s|r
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
      SpellFlames.cast(dummy, OrderId.Flamestrike, targetX, targetY, {
        damage: 45,
        every: 0.33,
        fullTime: 2.67,
        halfDamage: 20,
        halfEvery: 1,
        duration: 4,
        radius: 200,
        cap: 200,
        air: false,
        ground: true,
      });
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
