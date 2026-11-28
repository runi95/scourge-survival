import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

// 30 shells, shown as the item's charges. While any are left the hero fires
// one every 0.5 seconds at the nearest enemy unit within 700: 35 to every
// enemy within 150 of where it lands. The last shell starts a 10 second
// cooldown, after which the dump is back at 30
export class AmmoDump extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I01H");
  public readonly merchantItemTypeId = FourCC("I01G");
  public readonly recipe: number[] = [FourCC("I00O")];

  private readonly batteries = new Map<number, Timer[]>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    // (shells left when it was dropped stay on the item; one dropped with
    // none was restocking, which WeaponUpgradeSystem waits out)
    if (item.charges < 1) item.charges = 30;
    const restock = TimerUtils.newTimer();
    const cannon = TimerUtils.newTimer();
    const shoot = () => {
      if (item.charges < 1) return;
      const hero = vehicle.unit;
      const target = this.nearest(hero, owner);
      if (target == null) return;
      this.fire(hero, owner, target);
      item.charges -= 1;
      if (item.charges > 0) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      restock.start(this.cooldown, false, () => {
        item.charges = 30;
      });
    };
    cannon.start(0.5, true, shoot);
    this.batteries.set(itemId, [cannon, restock]);
    shoot();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const timers = this.batteries.get(itemId);
    this.batteries.delete(itemId);
    if (timers == null) return;
    for (const t of timers) TimerUtils.releaseTimer(t);
  }

  private nearest(hero: Unit, owner: MapPlayer): Unit | undefined {
    let target: Unit | undefined;
    let nearest = 0;
    const grp = Group.fromRange(700, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
      if (target == null || d < nearest) {
        target = u;
        nearest = d;
      }
    });
    grp.destroy();
    return target;
  }

  // An arcing shell from the hero to where the target stands now
  private fire(hero: Unit, owner: MapPlayer, target: Unit) {
    const sx = hero.x;
    const sy = hero.y;
    const tx = target.x;
    const ty = target.y;
    const dist = Math.sqrt((tx - sx) * (tx - sx) + (ty - sy) * (ty - sy));
    // 1200 a second, at least 0.2 s
    const steps = Math.max(4, Math.ceil(dist / 60));
    const missile = Effect.create(
      "Abilities/Weapons/Mortar/MortarMissile.mdl",
      sx,
      sy,
    );
    missile.setYaw(Atan2(ty - sy, tx - sx));
    let step = 0;

    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      step++;
      const f = step / steps;
      missile.x = sx + (tx - sx) * f;
      missile.y = sy + (ty - sy) * f;
      missile.z = 100 + 4 * Math.max(200, dist * 0.3) * f * (1 - f);
      if (step < steps) return;

      TimerUtils.releaseTimer(t);
      // Its death is the explosion
      missile.destroy();

      const at = Point.create(tx, ty);
      const grp = Group.fromRange(150, at);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        hero.damageTarget(
          u.handle,
          35,
          false,
          false,
          ATTACK_TYPE_SIEGE,
          DAMAGE_TYPE_NORMAL,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();
      at.destroy();
    });
  }
}
