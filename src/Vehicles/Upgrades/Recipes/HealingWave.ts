import { Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../Utility/Globals";
import { Group } from "../../../Utility/Group";

export class HealingWave extends WeaponUpgradeRecipe {
  public readonly cooldown = 5;
  public readonly itemTypeId = FourCC("I0GB");
  public readonly merchantItemTypeId = FourCC("I0GC");
  public readonly recipe: number[] = [FourCC("I0GA"), FourCC("I0GA")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitTypeId: number = FourCC("u000");
  private readonly waveAbilityId: number = FourCC("A06R");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    let wait = 0;
    const tick = () => {
      if (wait > 0) {
        wait -= 1;
        return;
      }

      const hero = vehicle.unit;
      const target = this.mostHurt(hero, owner);
      if (target == null) return;

      const dummy = Unit.create(owner, this.dummyUnitTypeId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 3);
      dummy.addAbility(this.waveAbilityId);
      if (!dummy.issueTargetOrder(OrderId.Healingwave, target)) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      wait = this.cooldown - 1;
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(1, true, tick);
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

  private mostHurt(hero: Unit, owner: MapPlayer): Unit | undefined {
    let best: Unit | undefined;
    let most = 1;
    const at = Point.create(hero.x, hero.y);
    const grp = Group.fromRange(900, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (u.owner.id !== owner.id) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      const missing = u.maxLife - u.life;
      if (missing > most) {
        best = u;
        most = missing;
      }
    });
    grp.destroy();
    at.destroy();
    return best;
  }
}
