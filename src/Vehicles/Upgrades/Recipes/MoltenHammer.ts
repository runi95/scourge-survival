import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { StunUtils } from "../../../Utility/StunUtils";

interface Hammer {
  timer: Timer;
  // Flying to its target, or lying where it fell; neither while the hero holds it
  missile: Effect | undefined;
  fire: Effect | undefined;
  target: Unit | undefined;
  x: number;
  y: number;
  // Seconds until the next throw, or seconds it has lain
  time: number;
}

// The hero has one red-hot hammer. It throws it at once, and again 1 second
// after it has it back in hand (1000 a second), at the enemy within 700 with
// the most enemies within 200 of it: 150 and a 2 s stun, and 100 to every
// other enemy within 200. The hammer lies where it fell and burns every enemy
// within 200 of it twice a second, 30 a second + 10 for every second it has
// lain. The hero picks it up by coming within 120 of it; after 10 seconds it
// flies back by itself
export class MoltenHammer extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I06W");
  public readonly merchantItemTypeId = FourCC("I06X");
  public readonly recipe: number[] = [FourCC("I05D"), FourCC("I003")];

  private readonly hammers = new Map<number, Hammer>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const hammer: Hammer = {
      timer: TimerUtils.newTimer(),
      missile: undefined,
      fire: undefined,
      target: undefined,
      x: 0,
      y: 0,
      // (thrown at once)
      time: 0,
    };
    this.hammers.set(itemId, hammer);

    const tick = () => {
      const hero = vehicle.unit;
      if (hammer.missile == null) {
        hammer.time -= 0.05;
        if (hammer.time > 0) return;
        const target = this.thickest(hero, owner);
        if (target == null) return;

        hero.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
        hammer.target = target;
        hammer.x = hero.x;
        hammer.y = hero.y;
        hammer.missile = Effect.create(
          "Abilities/Spells/Human/StormBolt/StormBoltMissile.mdl",
          hero.x,
          hero.y,
        );
        hammer.missile.z = 80;
        hammer.missile.setColor(255, 110, 50);
        return;
      }

      if (hammer.target != null) {
        const { target } = hammer;
        const dx = target.x - hammer.x;
        const dy = target.y - hammer.y;
        const d = Math.sqrt(dx * dx + dy * dy);
        if (d > 50) {
          hammer.x += (50 * dx) / d;
          hammer.y += (50 * dy) / d;
          hammer.missile.x = hammer.x;
          hammer.missile.y = hammer.y;
          hammer.missile.setYaw(Atan2(dy, dx));
          return;
        }
        hammer.x = target.x;
        hammer.y = target.y;
        hammer.target = undefined;
        hammer.time = 0;
        this.land(hero, owner, hammer, target);
        return;
      }

      const dx = hero.x - hammer.x;
      const dy = hero.y - hammer.y;
      hammer.time += 0.05;
      if (dx * dx + dy * dy <= 14400 || hammer.time >= this.cooldown) {
        this.quench(hammer);
        hammer.time = 1;
        hero.startAbilityCooldown(weaponDummyAbilityIds[weaponIndex], 1);
        return;
      }
      // Twice a second
      if (Math.floor(hammer.time * 2) == Math.floor((hammer.time - 0.05) * 2)) {
        return;
      }
      this.burn(
        hero,
        owner,
        hammer.x,
        hammer.y,
        15 + 5 * Math.floor(hammer.time),
        undefined,
      );
    };
    hammer.timer.start(0.05, true, tick);
    tick();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const hammer = this.hammers.get(itemId);
    this.hammers.delete(itemId);
    if (hammer == null) return;
    TimerUtils.releaseTimer(hammer.timer);
    this.quench(hammer);
  }

  private quench(hammer: Hammer) {
    hammer.missile?.destroy();
    hammer.fire?.destroy();
    hammer.missile = undefined;
    hammer.fire = undefined;
    hammer.target = undefined;
  }

  // The enemy with the most enemies within 200 of it
  private thickest(hero: Unit, owner: MapPlayer): Unit | undefined {
    const enemies: Unit[] = [];
    const grp = Group.fromRange(700, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();

    let target: Unit | undefined;
    let most = 0;
    for (const u of enemies) {
      let near = 0;
      for (const other of enemies) {
        if ((other.x - u.x) ** 2 + (other.y - u.y) ** 2 <= 40000) near++;
      }
      if (near > most) {
        target = u;
        most = near;
      }
    }
    return target;
  }

  private land(hero: Unit, owner: MapPlayer, hammer: Hammer, target: Unit) {
    Effect.create(
      "Abilities/Spells/Human/StormBolt/StormBoltTarget.mdl",
      hammer.x,
      hammer.y,
    ).destroy();
    Effect.create(
      "Abilities/Weapons/FireBallMissile/FireBallMissile.mdl",
      hammer.x,
      hammer.y,
    ).destroy();
    // It lies on the ground with its head down, in flames
    hammer.missile.z = 30;
    hammer.missile.setPitch(-1.2);
    hammer.missile.scale = 1.5;
    hammer.fire = Effect.create(
      "Environment/LargeBuildingFire/LargeBuildingFire1.mdl",
      hammer.x,
      hammer.y,
    );

    this.burn(hero, owner, hammer.x, hammer.y, 100, target);
    if (!target.isAlive()) return;
    hero.damageTarget(
      target.handle,
      150,
      false,
      false,
      ATTACK_TYPE_NORMAL,
      DAMAGE_TYPE_MAGIC,
      WEAPON_TYPE_WHOKNOWS,
    );
    if (target.isAlive()) StunUtils.stunUnit(target.handle, 2);
  }

  private burn(
    hero: Unit,
    owner: MapPlayer,
    x: number,
    y: number,
    damage: number,
    except: Unit | undefined,
  ) {
    const at = Point.create(x, y);
    const grp = Group.fromRange(200, at);
    grp.for((u) => {
      if (u == except) return;
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      hero.damageTarget(
        u.handle,
        damage,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_FIRE,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
    grp.destroy();
    at.destroy();
  }
}
