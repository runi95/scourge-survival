import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

// Every 2 seconds a black arrow (u02A) is shot at the weakest enemy within
// 600. The arrow unit has Black Arrow (A063, ACbk: no mana cost, autocast on
// by default), so an enemy that dies within 5 seconds of being hit rises as a
// Dark Minion (u01A) for 20 seconds
export class BlackArrow extends WeaponUpgradeRecipe {
  public readonly cooldown = 2.5;
  public readonly itemTypeId = FourCC("I0AG");
  public readonly merchantItemTypeId = FourCC("I0AH");
  public readonly recipe: number[] = [FourCC("I05J"), FourCC("I05K")];

  private readonly timers = new Map<number, Timer>();
  private readonly arrowUnitTypeId: number = FourCC("u02A");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const shoot = () => {
      let target: Unit | undefined;
      const grp = Group.fromRange(600, vehicle.unit.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        if (target != null && u.life >= target.life) return;
        target = u;
      });
      grp.destroy();

      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      if (target == null) return;

      const { x, y } = vehicle.unit;
      const arrow = Unit.create(owner, this.arrowUnitTypeId, x, y);
      arrow.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      arrow.issueTargetOrder("attack", target);
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, shoot);
    shoot();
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
