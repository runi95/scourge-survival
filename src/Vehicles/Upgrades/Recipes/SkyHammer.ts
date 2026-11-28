import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { StunUtils } from "../../../Utility/StunUtils";

// 10 charges, shown as the item's charges. While any are left a hammer falls
// every second on the nearest enemy within 600 of the hero and uses up one.
// It hits as hard as the charges it had: 60 and a 0.2 s stun for every
// charge, and half the damage and the stun to every other enemy within
// 100 + 15 for every charge. The last charge starts a 30 second cooldown,
// after which the hammer is back at 10
export class SkyHammer extends WeaponUpgradeRecipe {
  public readonly cooldown = 30;
  public readonly itemTypeId = FourCC("I07A");
  public readonly merchantItemTypeId = FourCC("I07B");
  public readonly recipe: number[] = [FourCC("I05D"), FourCC("I05D")];

  private readonly skies = new Map<number, Timer[]>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    // (charges left when it was dropped stay on the item; one dropped with
    // none was on its 30 s cooldown, which WeaponUpgradeSystem waits out)
    if (item.charges < 1) item.charges = 10;
    const gather = TimerUtils.newTimer();
    const hammers = TimerUtils.newTimer();
    const strike = () => {
      const charges = item.charges;
      if (charges < 1) return;
      const hero = vehicle.unit;
      const target = this.nearest(hero, owner);
      if (target == null) return;
      this.fall(hero, owner, target, charges);
      item.charges = charges - 1;
      if (charges > 1) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      gather.start(this.cooldown, false, () => {
        item.charges = 10;
      });
    };
    hammers.start(1, true, strike);
    this.skies.set(itemId, [hammers, gather]);
    strike();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const timers = this.skies.get(itemId);
    this.skies.delete(itemId);
    if (timers == null) return;
    for (const t of timers) TimerUtils.releaseTimer(t);
  }

  private nearest(hero: Unit, owner: MapPlayer): Unit | undefined {
    let target: Unit | undefined;
    let nearest = 0;
    const grp = Group.fromRange(600, hero.point);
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

  // Drops from 600 up onto the target in 0.3 s
  private fall(hero: Unit, owner: MapPlayer, target: Unit, charges: number) {
    const hammer = Effect.create(
      "Abilities/Spells/Human/StormBolt/StormBoltMissile.mdl",
      target.x,
      target.y,
    );
    hammer.scale = 1 + charges / 5;
    hammer.setPitch(-Math.PI / 2);
    let step = 0;

    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      step++;
      hammer.x = target.x;
      hammer.y = target.y;
      hammer.z = 600 - 100 * step;
      if (step < 6) return;

      TimerUtils.releaseTimer(t);
      hammer.destroy();
      const x = target.x;
      const y = target.y;
      Effect.create(
        "Abilities/Spells/Human/ThunderClap/ThunderClapCaster.mdl",
        x,
        y,
      ).destroy();
      Effect.create(
        "Abilities/Spells/Human/StormBolt/StormBoltTarget.mdl",
        x,
        y,
      ).destroy();

      const at = Point.create(x, y);
      const grp = Group.fromRange(100 + 15 * charges, at);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        hero.damageTarget(
          u.handle,
          u === target ? 60 * charges : 30 * charges,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
        if (u.isAlive()) StunUtils.stunUnit(u.handle, 0.2 * charges);
      });
      grp.destroy();
      at.destroy();
    });
  }
}
