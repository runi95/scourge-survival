import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Spiral {
  tornado: Unit;
  prey: Unit | undefined;
  // Half seconds the prey has been in the eye
  held: number;
  timers: Timer[];
}

// A tornado (n028: the Tornado's n001 without wandering, so its damage aura
// A001, toss A002 and slow aura Aasl) for as long as the item is held. It
// hunts the visible enemy unit with the most life within 900 of the hero and
// moves onto it at 450 a second, staying on top of it until it dies or is
// more than 900 from the hero. Every 0.5 s its prey takes 20 + 10 for every
// half second it has been in the eye (within 100), up to 100; one that gets
// out of the eye starts over. Without prey it comes back to the hero
export class DeathSpiral extends WeaponUpgradeRecipe {
  public readonly cooldown = 0.5;
  public readonly itemTypeId = FourCC("I0E2");
  public readonly merchantItemTypeId = FourCC("I0E3");
  public readonly recipe: number[] = [FourCC("I00X"), FourCC("I05Q")];

  private readonly spirals = new Map<number, Spiral>();
  private readonly tornadoUnitId: number = FourCC("n028");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const hero = vehicle.unit;
    const spiral: Spiral = {
      tornado: Unit.create(owner, this.tornadoUnitId, hero.x, hero.y),
      prey: undefined,
      held: 0,
      timers: [],
    };
    this.spirals.set(itemId, spiral);

    const moves = TimerUtils.newTimer();
    moves.start(0.03125, true, () => {
      const { tornado, prey } = spiral;
      const tx = prey != null ? prey.x : hero.x;
      const ty = prey != null ? prey.y : hero.y;
      const dx = tx - tornado.x;
      const dy = ty - tornado.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d < 1) return;
      const step = Math.min(1, 14 / d);
      tornado.x = tornado.x + dx * step;
      tornado.y = tornado.y + dy * step;
    });

    const cuts = TimerUtils.newTimer();
    cuts.start(0.5, true, () => {
      const { tornado } = spiral;
      const { prey } = spiral;
      if (
        prey == null ||
        !prey.isAlive() ||
        (prey.x - hero.x) ** 2 + (prey.y - hero.y) ** 2 > 900 * 900
      ) {
        spiral.prey = this.hunt(hero, owner);
        spiral.held = 0;
        if (spiral.prey != null) {
          hero.startAbilityCooldown(
            weaponDummyAbilityIds[weaponIndex],
            this.cooldown,
          );
        }
        return;
      }

      if ((prey.x - tornado.x) ** 2 + (prey.y - tornado.y) ** 2 > 100 * 100) {
        spiral.held = 0;
        return;
      }
      hero.damageTarget(
        prey.handle,
        Math.min(100, 20 + 10 * spiral.held),
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
      spiral.held++;
    });
    spiral.timers.push(moves, cuts);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const spiral = this.spirals.get(itemId);
    this.spirals.delete(itemId);
    if (spiral == null) return;
    for (const t of spiral.timers) TimerUtils.releaseTimer(t);
    spiral.tornado.kill();
  }

  // The visible enemy with the most life within 900 of the hero
  private hunt(hero: Unit, owner: MapPlayer): Unit | undefined {
    let prey: Unit | undefined;
    let most = 0;
    const grp = Group.fromRange(900, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (!u.isVisible(owner)) return;
      if (u.life <= most) return;

      most = u.life;
      prey = u;
    });
    grp.destroy();
    return prey;
  }
}
