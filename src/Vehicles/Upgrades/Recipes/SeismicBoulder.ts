import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

export class SeismicBoulder extends WeaponUpgradeRecipe {
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I07U");
  public readonly merchantItemTypeId = FourCC("I07V");
  public readonly recipe: number[] = [FourCC("I002"), FourCC("I05F")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly abilityId: number = FourCC("A00B");
  private readonly unitTypeId: number = FourCC("u01P");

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

      const enemies: Unit[] = [];
      const grp = Group.fromRange(800, vehicle.unit.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (u.isUnitType(UNIT_TYPE_FLYING)) return;

        enemies.push(u);
      });
      grp.destroy();

      if (enemies.length === 0) return;

      const hx = vehicle.unit.x;
      const hy = vehicle.unit.y;
      const target =
        enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
      {
        const missile = Unit.create(owner, this.unitTypeId, hx, hy);
        missile.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1.5);
        missile.issueTargetOrder("attack", target);
      }
      {
        const at = { x: target.x, y: target.y };
        // The boulder (u01P's attack, 900 a second) lands distance / 900
        // seconds after the throw
        const flight = Math.sqrt((at.x - hx) ** 2 + (at.y - hy) ** 2) / 900;
        const later: Timer = TimerUtils.newTimer();
        later.start(flight, false, () => {
          TimerUtils.releaseTimer(later);
          const startAngle = RandomNumberGenerator.random(0, 359);
          for (const angle of [0, 90, 180, 270]) {
            const radians = (startAngle + angle) * MULT;
            {
              const dummy = Unit.create(owner, this.dummyUnitId, at.x, at.y);
              dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 3);
              dummy.addAbility(this.abilityId);
              dummy.issueOrderAt(
                "shockwave",
                at.x + 400 * Math.cos(radians),
                at.y + 400 * Math.sin(radians),
              );
            }
          }
        });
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
