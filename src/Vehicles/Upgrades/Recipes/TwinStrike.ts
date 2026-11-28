import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

export class TwinStrike extends WeaponUpgradeRecipe {
  public readonly cooldown = 2.5;
  public readonly itemTypeId = FourCC("I0EQ");
  public readonly merchantItemTypeId = FourCC("I0ER");
  public readonly recipe: number[] = [FourCC("I05Q"), FourCC("I05Q")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly abilityId: number = FourCC("A01D");
  // Every Shadow Strike ability (all AEsh based) applies this buff.
  private readonly poisonBuffId: number = FourCC("BEsh");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const tick = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      // Enemies already poisoned by any Shadow Strike weapon are only struck
      // when there are not enough unpoisoned ones, since a new strike would
      // just restart their poison.
      const unpoisoned: Unit[] = [];
      const poisoned: Unit[] = [];
      const grp = Group.fromRange(700, vehicle.unit.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        if (u.getAbilityLevel(this.poisonBuffId) > 0) poisoned.push(u);
        else unpoisoned.push(u);
      });
      grp.destroy();

      const hx = vehicle.unit.x;
      const hy = vehicle.unit.y;
      for (let i = 0; i < 2; i++) {
        const pool = unpoisoned.length > 0 ? unpoisoned : poisoned;
        if (pool.length === 0) break;

        const index = RandomNumberGenerator.random(0, pool.length - 1);
        const target = pool[index];
        pool[index] = pool[pool.length - 1];
        pool.pop();
        {
          const dummy = Unit.create(owner, this.dummyUnitId, hx, hy);
          dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 11);
          dummy.addAbility(this.abilityId);
          dummy.issueTargetOrder("shadowstrike", target);
        }
      }
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, tick);
    tick();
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
