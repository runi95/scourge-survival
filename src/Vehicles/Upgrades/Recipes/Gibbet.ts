import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { StunUtils } from "../../../Utility/StunUtils";

interface Hanging {
  unit: Unit;
  base: number;
  // Seconds until it falls, and that it has hung
  left: number;
  hung: number;
}

interface Gallows {
  hanging: Hanging[];
  // Enemies that fell, and for how long they can't be strung up again
  spared: Map<Unit, number>;
  // Seconds until the next bolt with nobody hanging
  idle: number;
  timers: Timer[];
}

// Every 3 seconds spikes run 800 towards the nearest enemy ground unit (800 a
// second): 120 to every enemy ground unit within 110 of their head, and it hangs
// in the air, stunned, for 1.5 s. Every 0.5 s a bolt (u02I: 38 - 42, curses like
// Shadow Bolt) at the hanging enemy that would fall first, adding 0.5 s, up to
// 5 s in all; it can't be strung up again for 5 s. With nobody hanging a bolt
// every 1.5 s at the nearest enemy within 600
export class Gibbet extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I0BS");
  public readonly merchantItemTypeId = FourCC("I0BT");
  public readonly recipe: number[] = [FourCC("I05J"), FourCC("I001")];

  private readonly sets = new Map<number, Gallows>();
  private readonly boltUnitTypeId: number = FourCC("u02I");
  private readonly crowFormAbilityId: number = FourCC("Amrf");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const set: Gallows = {
      hanging: [],
      spared: new Map<Unit, number>(),
      idle: 0,
      timers: [],
    };
    this.sets.set(itemId, set);

    const spikes = TimerUtils.newTimer();
    spikes.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      const target = this.nearest(hero, owner, 800, set, true);
      if (target == null) return;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.burst(hero, owner, set, Atan2(target.y - hero.y, target.x - hero.x));
    });

    const gallows = TimerUtils.newTimer();
    gallows.start(0.5, true, () => {
      const hero = vehicle.unit;
      for (const [u, left] of [...set.spared]) {
        if (left <= 0.5) set.spared.delete(u);
        else set.spared.set(u, left - 0.5);
      }

      let first: Hanging | undefined;
      for (let i = set.hanging.length - 1; i >= 0; i--) {
        const h = set.hanging[i];
        h.left -= 0.5;
        h.hung += 0.5;
        if (!h.unit.isAlive() || h.left <= 0 || h.hung >= 5) {
          set.hanging.splice(i, 1);
          this.drop(set, h);
          continue;
        }
        if (first == null || h.left < first.left) first = h;
      }

      set.idle -= 0.5;
      if (first != null) {
        first.left += 0.5;
        StunUtils.stunUnit(first.unit.handle, 0.5);
        this.bolt(hero, owner, first.unit);
        return;
      }
      if (set.idle > 0) return;
      const target = this.nearest(hero, owner, 600, set, false);
      if (target == null) return;
      set.idle = 1.5;
      this.bolt(hero, owner, target);
    });
    set.timers.push(spikes, gallows);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const set = this.sets.get(itemId);
    this.sets.delete(itemId);
    if (set == null) return;
    for (const t of set.timers) TimerUtils.releaseTimer(t);
    for (const h of set.hanging) this.drop(set, h);
    set.hanging.length = 0;
  }

  private nearest(
    hero: Unit,
    owner: MapPlayer,
    range: number,
    set: Gallows,
    onTheGround: boolean,
  ): Unit | undefined {
    let target: Unit | undefined;
    let nearest = 0;
    const grp = Group.fromRange(range, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (onTheGround) {
        if (u.isUnitType(UNIT_TYPE_FLYING)) return;
        if (set.spared.has(u)) return;
        if (set.hanging.some((h) => h.unit === u)) return;
      }

      const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
      if (target == null || d < nearest) {
        target = u;
        nearest = d;
      }
    });
    grp.destroy();
    return target;
  }

  private burst(hero: Unit, owner: MapPlayer, set: Gallows, radians: number) {
    let x = hero.x;
    let y = hero.y;
    const dx = 40 * Math.cos(radians);
    const dy = 40 * Math.sin(radians);
    const struck = new Set<Unit>();
    let step = 0;
    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      step++;
      x += dx;
      y += dy;
      if (step % 2 === 0) {
        Effect.create(
          "Abilities/Spells/Undead/Impale/ImpaleMissTarget.mdl",
          x,
          y,
        ).destroy();
      }
      const at = Point.create(x, y);
      const grp = Group.fromRange(110, at);
      grp.for((u) => {
        if (struck.has(u)) return;
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (u.isUnitType(UNIT_TYPE_FLYING)) return;

        struck.add(u);
        hero.damageTarget(
          u.handle,
          120,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
        if (u.isAlive()) this.stringUp(set, u);
      });
      grp.destroy();
      at.destroy();
      if (step >= 20) TimerUtils.releaseTimer(t);
    });
  }

  private stringUp(set: Gallows, u: Unit) {
    if (set.spared.has(u)) return;
    if (set.hanging.some((h) => h.unit === u)) return;
    Effect.create(
      "Abilities/Spells/Undead/Impale/ImpaleHitTarget.mdl",
      u.x,
      u.y,
    ).destroy();
    StunUtils.stunUnit(u.handle, 1.5);
    u.addAbility(this.crowFormAbilityId);
    u.removeAbility(this.crowFormAbilityId);
    const base = u.getflyHeight();
    u.setflyHeight(base + 250, 1000);
    set.hanging.push({ unit: u, base, left: 1.5, hung: 0 });
  }

  private drop(set: Gallows, h: Hanging) {
    set.spared.set(h.unit, 5);
    if (h.unit.isAlive()) h.unit.setflyHeight(h.base, 1500);
  }

  private bolt(hero: Unit, owner: MapPlayer, target: Unit) {
    const bolt = Unit.create(owner, this.boltUnitTypeId, hero.x, hero.y);
    bolt.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
    bolt.issueTargetOrder("attack", target);
  }
}
