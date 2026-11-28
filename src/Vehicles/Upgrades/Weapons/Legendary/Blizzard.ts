import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { Globals } from "../../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { Group } from "../../../../Utility/Group";
import { SpellWaves } from "../../../../Utility/SpellWaves";
import { Race } from "../../../../Game/Race";

// Every 8 s a dummy at the hero casts Blizzard (A041) on a random enemy unit
// within 800: 3 waves, 1 s apart, each landing 0.9 s after it starts for 150
// to every enemy unit within 200 (SpellWaves, so overlapping Blizzards add
// up; the ability deals nothing and only shows the waves)
export class Blizzard extends WeaponUpgrade {
  public readonly rarity = VehicleUpgradeRarity.LEGENDARY;
  public readonly race = Race.HUMAN;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNBlizzard.blp";
  public readonly cost = 500;
  public readonly cooldown = 13;
  public readonly itemTypeId = FourCC("I05E");
  public readonly description = (
    level: number,
  ) => `Calls down waves of freezing ice shards on a random enemy unit and everything around it.

Damage: |cffffcc003 x 150|r
Cooldown: |cffffcc008s|r
Range: |cffffcc00800|r
Area of effect: |cffffcc00200|r
Targets: |cffffcc00air & ground|r
Damage type: |cffffcc00spell|r`;

  private readonly timers = new Map<number, Timer>();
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
      const enemies: Unit[] = [];
      const grp = Group.fromRange(800, vehicle.unit.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        enemies.push(u);
      });
      grp.destroy();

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

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, blizzard);
    blizzard();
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
