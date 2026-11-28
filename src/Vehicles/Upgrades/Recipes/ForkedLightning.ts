import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

// Every 5 seconds a dummy at the hero casts Forked Lightning (A05T, ACfl:
// 175 to the 5 enemies nearest the target in a cone 900 long, 125 to either
// side at the caster and 300 at its end) at the enemy unit within 700 whose
// cone holds the most enemy units
export class ForkedLightning extends WeaponUpgradeRecipe {
  public readonly cooldown = 6;
  public readonly itemTypeId = FourCC("I03X");
  public readonly merchantItemTypeId = FourCC("I03Y");
  public readonly recipe: number[] = [FourCC("I00Q"), FourCC("I0FB")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly forkAbilityId: number = FourCC("A05T");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    const fork = () => {
      const hero = vehicle.unit;
      const target = this.aim(hero, owner);
      if (target == null) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const facing =
        (Atan2(target.y - hero.y, target.x - hero.x) * 180) / Math.PI;
      const dummy = Unit.create(
        owner,
        this.dummyUnitId,
        hero.x,
        hero.y,
        facing,
      );
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
      dummy.addAbility(this.forkAbilityId);
      dummy.issueTargetOrder("forkedlightning", target);
    };
    t.start(this.cooldown, true, fork);
    fork();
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

  // The enemy within 700 whose cone holds the most enemies (the nearest of
  // those that tie)
  private aim(hero: Unit, owner: MapPlayer): Unit | undefined {
    const enemies: Unit[] = [];
    const grp = Group.fromRange(900, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();

    let best: Unit | undefined;
    let most = 0;
    let nearest = 0;
    for (const c of enemies) {
      const cx = c.x - hero.x;
      const cy = c.y - hero.y;
      const d = Math.sqrt(cx * cx + cy * cy);
      if (d > 700) continue;
      const ca = d > 1 ? cx / d : 1;
      const sa = d > 1 ? cy / d : 0;
      let count = 0;
      for (const v of enemies) {
        const vx = v.x - hero.x;
        const vy = v.y - hero.y;
        const along = vx * ca + vy * sa;
        if (along < 0 || along > 900) continue;
        if (Math.abs(vx * sa - vy * ca) <= 125 + (175 * along) / 900) count++;
      }
      if (best == null || count > most || (count === most && d < nearest)) {
        best = c;
        most = count;
        nearest = d;
      }
    }
    return best;
  }
}
