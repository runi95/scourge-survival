import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { StunUtils } from "../../../Utility/StunUtils";

// Every 2 seconds a salvo of 4 rockets (1200 a second, 80 each), shared out
// between the flying enemies within 900 of the hero, nearest first. A flying
// enemy a rocket hits is knocked out of the sky: it crashes for 100 to itself
// and to every enemy ground unit within 200 of where it comes down, and lies
// there stunned for 2 s before it takes off again. With nothing in the sky
// the whole salvo goes to the nearest enemy ground unit within 900, and the
// first rocket stuns it for 1 s
export class Barrage extends WeaponUpgradeRecipe {
  public readonly cooldown = 2;
  public readonly itemTypeId = FourCC("I074");
  public readonly merchantItemTypeId = FourCC("I075");
  public readonly recipe: number[] = [FourCC("I00N"), FourCC("I05D")];

  private readonly timers = new Map<number, Timer>();
  // Flying enemies lying on the ground
  private readonly downed = new Set<Unit>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      const flying: Unit[] = [];
      let nearest: Unit | undefined;
      let nearestDistance = 0;
      const grp = Group.fromRange(900, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        if (u.isUnitType(UNIT_TYPE_FLYING) && !this.downed.has(u)) {
          flying.push(u);
          return;
        }
        const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
        if (nearest == null || d < nearestDistance) {
          nearest = u;
          nearestDistance = d;
        }
      });
      grp.destroy();
      if (flying.length == 0 && nearest == null) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      flying.sort(
        (a, b) =>
          (a.x - hero.x) ** 2 +
          (a.y - hero.y) ** 2 -
          ((b.x - hero.x) ** 2 + (b.y - hero.y) ** 2),
      );
      for (let i = 0; i < 4; i++) {
        const target = flying.length > 0 ? flying[i % flying.length] : nearest;
        this.launch(hero, owner, target, i);
      }
    });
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

  // The rockets of a salvo leave the hero side by side
  private launch(hero: Unit, owner: MapPlayer, target: Unit, i: number) {
    const facing = Atan2(target.y - hero.y, target.x - hero.x);
    let x = hero.x + (i - 1.5) * 40 * Math.cos(facing + Math.PI / 2);
    let y = hero.y + (i - 1.5) * 40 * Math.sin(facing + Math.PI / 2);
    const rocket = Effect.create(
      "Abilities/Spells/Other/TinkerRocket/TinkerRocketMissile.mdl",
      x,
      y,
    );
    rocket.z = 100;

    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      const dx = target.x - x;
      const dy = target.y - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 60 && target.isAlive()) {
        x += (60 * dx) / d;
        y += (60 * dy) / d;
        rocket.x = x;
        rocket.y = y;
        rocket.z = 100 + target.getflyHeight() * (1 - d / 900);
        rocket.setYaw(Atan2(dy, dx));
        return;
      }

      TimerUtils.releaseTimer(t);
      // Its death is the explosion
      rocket.destroy();
      if (!target.isAlive()) return;
      hero.damageTarget(
        target.handle,
        80,
        false,
        false,
        ATTACK_TYPE_SIEGE,
        DAMAGE_TYPE_NORMAL,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (!target.isAlive()) return;
      if (!target.isUnitType(UNIT_TYPE_FLYING)) {
        if (i == 0) StunUtils.stunUnit(target.handle, 1);
      } else if (!this.downed.has(target)) {
        this.shootDown(hero, owner, target);
      }
    });
  }

  private shootDown(hero: Unit, owner: MapPlayer, flyer: Unit) {
    this.downed.add(flyer);
    StunUtils.stunUnit(flyer.handle, 2.3);
    flyer.setflyHeight(0, 1500);

    const t = TimerUtils.newTimer();
    t.start(0.3, false, () => {
      if (flyer.isAlive()) {
        Effect.create(
          "Abilities/Spells/Human/ThunderClap/ThunderClapCaster.mdl",
          flyer.x,
          flyer.y,
        ).destroy();
        const at = Point.create(flyer.x, flyer.y);
        const grp = Group.fromRange(200, at);
        grp.for((u) => {
          if (!u.isAlive()) return;
          if (!u.isEnemy(owner)) return;
          if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
          if (u != flyer && u.isUnitType(UNIT_TYPE_FLYING)) return;

          hero.damageTarget(
            u.handle,
            100,
            false,
            false,
            ATTACK_TYPE_SIEGE,
            DAMAGE_TYPE_NORMAL,
            WEAPON_TYPE_WHOKNOWS,
          );
        });
        grp.destroy();
        at.destroy();
      }

      t.start(2, false, () => {
        TimerUtils.releaseTimer(t);
        this.downed.delete(flyer);
        if (flyer.isAlive()) flyer.setflyHeight(flyer.defaultFlyHeight, 600);
      });
    });
  }
}
