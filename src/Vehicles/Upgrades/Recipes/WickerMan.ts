import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Cage {
  prey: Unit;
  // Seconds of it left, and until its next burn
  left: number;
  burn: number;
  flames: Effect;
}

interface Wickers {
  cages: Cage[];
  timers: Timer[];
}

// Every 3.5 seconds an arrow (20, 1200 a second) at the enemy ground unit with
// the most life within 700: it is rooted (A05Q: 40 a second, disarmed, 4 s) and
// every second 30 to every enemy within 250 of it. If it dies while caged, the
// nearest enemy ground unit within 400 of it that isn't caged is caged anew
export class WickerMan extends WeaponUpgradeRecipe {
  public readonly cooldown = 3.5;
  public readonly itemTypeId = FourCC("I0EC");
  public readonly merchantItemTypeId = FourCC("I0ED");
  public readonly recipe: number[] = [FourCC("I04P"), FourCC("I05P")];

  private readonly sets = new Map<number, Wickers>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly rootsAbilityId: number = FourCC("A05Q");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const set: Wickers = { cages: [], timers: [] };
    this.sets.set(itemId, set);

    const arrows = TimerUtils.newTimer();
    arrows.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      const target = this.toughest(hero, owner, set);
      if (target == null) return;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.shoot(hero, owner, set, target);
    });

    const burning = TimerUtils.newTimer();
    burning.start(0.5, true, () => this.burn(vehicle.unit, owner, set));
    set.timers.push(arrows, burning);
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
    for (const cage of set.cages) cage.flames.destroy();
    set.cages.length = 0;
  }

  private toughest(
    hero: Unit,
    owner: MapPlayer,
    set: Wickers,
  ): Unit | undefined {
    let target: Unit | undefined;
    const grp = Group.fromRange(700, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;
      if (set.cages.some((c) => c.prey === u)) return;
      if (target != null && u.life <= target.life) return;

      target = u;
    });
    grp.destroy();
    return target;
  }

  private shoot(hero: Unit, owner: MapPlayer, set: Wickers, target: Unit) {
    const missile = Effect.create(
      "Abilities/Weapons/SearingArrow/SearingArrowMissile.mdl",
      hero.x,
      hero.y,
    );
    missile.z = 90;
    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      const dx = target.x - missile.x;
      const dy = target.y - missile.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 36) {
        missile.x += (36 * dx) / d;
        missile.y += (36 * dy) / d;
        missile.setYaw(Atan2(dy, dx));
        return;
      }
      TimerUtils.releaseTimer(t);
      missile.destroy();
      if (!target.isAlive()) return;
      hero.damageTarget(
        target.handle,
        20,
        false,
        false,
        ATTACK_TYPE_PIERCE,
        DAMAGE_TYPE_NORMAL,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (target.isAlive()) this.weave(owner, set, target);
    });
  }

  private weave(owner: MapPlayer, set: Wickers, prey: Unit) {
    if (set.cages.some((c) => c.prey === prey)) return;
    const dummy = Unit.create(owner, this.dummyUnitId, prey.x, prey.y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 5);
    dummy.addAbility(this.rootsAbilityId);
    dummy.issueTargetOrder("entanglingroots", prey);
    set.cages.push({
      prey,
      left: 4,
      burn: 0,
      flames: Effect.createAttachment(
        "Abilities/Spells/Other/ImmolationRed/ImmolationRedTarget.mdl",
        prey,
        "origin",
      ),
    });
  }

  private burn(hero: Unit, owner: MapPlayer, set: Wickers) {
    for (let i = set.cages.length - 1; i >= 0; i--) {
      const cage = set.cages[i];
      if (!cage.prey.isAlive()) {
        set.cages.splice(i, 1);
        cage.flames.destroy();
        const next = this.nearestTo(owner, set, cage.prey.x, cage.prey.y);
        if (next != null) this.weave(owner, set, next);
        continue;
      }
      cage.left -= 0.5;
      if (cage.left <= 0) {
        set.cages.splice(i, 1);
        cage.flames.destroy();
        continue;
      }
      cage.burn -= 0.5;
      if (cage.burn > 0) continue;
      cage.burn = 1;
      const grp = Group.fromRange(250, cage.prey.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        Effect.createAttachment(
          "Abilities/Spells/NightElf/Immolation/ImmolationDamage.mdl",
          u,
          "head",
        ).destroy();
        hero.damageTarget(
          u.handle,
          30,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();
    }
  }

  private nearestTo(
    owner: MapPlayer,
    set: Wickers,
    x: number,
    y: number,
  ): Unit | undefined {
    let next: Unit | undefined;
    let nearest = 0;
    const at = Point.create(x, y);
    const grp = Group.fromRange(400, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;
      if (set.cages.some((c) => c.prey === u)) return;

      const d = (u.x - x) ** 2 + (u.y - y) ** 2;
      if (next == null || d < nearest) {
        next = u;
        nearest = d;
      }
    });
    grp.destroy();
    at.destroy();
    return next;
  }
}
