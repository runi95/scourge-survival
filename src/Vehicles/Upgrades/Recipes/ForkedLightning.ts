import { Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { enemiesInRange } from "../../../Utility/Enemies";

export class ForkedLightning extends WeaponUpgradeRecipe {
  public readonly cooldown = 6;
  public readonly itemTypeId = FourCC("I03X");
  public readonly merchantItemTypeId = FourCC("I03Y");
  public readonly recipe: number[] = [FourCC("I00Q"), FourCC("I00Q")];

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly forkAbilityId: number = FourCC("A05T");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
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
    this.timers.start(itemId, this.cooldown, fork);
    fork();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    this.timers.release(itemId);
  }

  private aim(hero: Unit, owner: MapPlayer): Unit | undefined {
    const enemies = enemiesInRange(owner, hero.x, hero.y, 900);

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
