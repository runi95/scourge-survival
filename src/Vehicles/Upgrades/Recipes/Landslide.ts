import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

// Every 2.5 seconds a boulder at the farthest enemy ground unit within 800. It
// flies at 900 a second to where that enemy stood and lands there, whether it is
// still there or not: 59 - 60 to every enemy ground unit within 50 of it, half
// that within 100 and a quarter within 150. Then it rolls back 1100 towards and
// past the hero at 600 a second; every enemy ground unit within 150 of its path
// takes 90, once per boulder
export class Landslide extends WeaponUpgradeRecipe {
  public readonly cooldown = 2.5;
  public readonly itemTypeId = FourCC("I08E");
  public readonly merchantItemTypeId = FourCC("I08F");
  public readonly recipe: number[] = [FourCC("I05H"), FourCC("I05H")];

  private readonly timers = new Map<number, Timer>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    const lob = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      let target: Unit | undefined;
      let targetDist = 0;
      const grp = Group.fromRange(800, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (u.isUnitType(UNIT_TYPE_FLYING)) return;

        const dx = u.x - hero.x;
        const dy = u.y - hero.y;
        if (dx * dx + dy * dy > targetDist) {
          target = u;
          targetDist = dx * dx + dy * dy;
        }
      });
      grp.destroy();
      if (target == null) return;

      this.lob(hero, owner, target.x, target.y);
    };
    t.start(this.cooldown, true, lob);
    lob();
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

  // In an arc to where the enemy stood, then down and rolling
  private lob(hero: Unit, owner: MapPlayer, tx: number, ty: number) {
    const sx = hero.x;
    const sy = hero.y;
    const dx = tx - sx;
    const dy = ty - sy;
    const distance = Math.sqrt(dx * dx + dy * dy);
    // 27 a step is 900 a second
    const steps = Math.max(5, Math.ceil(distance / 27));
    const boulder = Effect.create(
      "Abilities/Weapons/DemolisherMissile/DemolisherMissile.mdl",
      sx,
      sy,
    );
    boulder.setYaw(Atan2(dy, dx));
    let step = 0;

    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      step++;
      const f = step / steps;
      boulder.x = sx + dx * f;
      boulder.y = sy + dy * f;
      boulder.z = 60 + 0.8 * distance * f * (1 - f);
      if (step < steps) return;
      TimerUtils.releaseTimer(t);
      // Its death is the impact
      boulder.destroy();
      this.crush(hero, owner, tx, ty);
      this.roll(hero, owner, tx, ty);
    });
  }

  private crush(hero: Unit, owner: MapPlayer, x: number, y: number) {
    const damage = 58 + RandomNumberGenerator.random(1, 2);
    const at = Point.create(x, y);
    const grp = Group.fromRange(150, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      const d = (u.x - x) ** 2 + (u.y - y) ** 2;
      const share = d <= 50 * 50 ? 1 : d <= 100 * 100 ? 0.5 : 0.25;
      hero.damageTarget(
        u.handle,
        damage * share,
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

  // From where it landed, back towards the hero and past it
  private roll(hero: Unit, owner: MapPlayer, x: number, y: number) {
    const radians = Atan2(hero.y - y, hero.x - x);
    const ca = Math.cos(radians);
    const sa = Math.sin(radians);
    const rock = Effect.create(
      "Abilities/Weapons/DemolisherMissile/DemolisherMissile.mdl",
      x,
      y,
    );
    rock.scale = 1.5;
    rock.setYaw(radians);
    const crushed: Unit[] = [];
    let rolled = 0;

    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      rolled += 30;
      const rx = x + rolled * ca;
      const ry = y + rolled * sa;
      rock.x = rx;
      rock.y = ry;
      rock.setPitch(-rolled / 50);

      const at = Point.create(rx, ry);
      const grp = Group.fromRange(150, at);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (u.isUnitType(UNIT_TYPE_FLYING)) return;
        if (crushed.indexOf(u) >= 0) return;

        crushed.push(u);
        hero.damageTarget(
          u.handle,
          90,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();
      at.destroy();

      if (rolled < 1100) return;
      TimerUtils.releaseTimer(t);
      rock.destroy();
    });
  }
}
