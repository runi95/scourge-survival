import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Group } from "../../../Utility/Group";
import { Globals } from "../../../Utility/Globals";

const MULT = Math.PI / 180;

interface Spirit {
  timer: Timer;
  wolf: Unit | undefined;
  // Seconds until a fallen wolf is back, and until its next spirit link
  back: number;
  link: number;
}

// Healing Ward + Feral Spirit, the ward on the move: a great spirit wolf
// (o00I: the Spirit Wolf osw3, 1500 life, 70 - 80 every 1.2 s, its 15% x2
// crit) for as long as the item is held, appearing 150 from the hero on the
// side of the nearest enemy ground unit within 600 (anywhere without one;
// Feral Spirit's art) and back 15 s after it falls. It carries a Healing Ward's
// aura (A06Z: the player's units within 500 of it heal a flat 30 a second, as
// the Healing Ward does), so the healing goes where the fight is. Every 15 s
// while it lives, with the hero within 900, a dummy at it casts Spirit Link on
// the hero (A070, the Spirit Walker's: the hero and up to 3 more of the
// player's organic units within 500 of each other, the wolf among them, share
// half of the damage any of them takes, for 10 s; its Master Training
// requirement cleared). The wolf has no Spirit Link to click, only a passive
// that tells of it (A07A, Evasion at 0%). Leashed like the other permanent
// summons: more than 600 from the hero it is sent back; idle, it is sent at
// the nearest enemy ground unit within 600 of the hero (left to itself it
// hardly takes up the enemies at the hero), and with none it attack-moves to
// the hero when more than 300 away
export class HealingSpirit extends WeaponUpgradeRecipe {
  public readonly cooldown = 15;
  public readonly itemTypeId = FourCC("I0GK");
  public readonly merchantItemTypeId = FourCC("I0GL");
  public readonly recipe: number[] = [FourCC("I0GA"), FourCC("I05I")];

  private readonly spirits = new Map<number, Spirit>();
  private readonly wolfUnitTypeId: number = FourCC("o00I");
  private readonly dummyUnitTypeId: number = FourCC("u000");
  private readonly linkAbilityId: number = FourCC("A070");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const spirit: Spirit = {
      timer: TimerUtils.newTimer(),
      wolf: undefined,
      back: 0,
      link: 1,
    };
    this.spirits.set(itemId, spirit);

    const tick = () => {
      const hero = vehicle.unit;
      const { wolf } = spirit;
      if (wolf == null || !wolf.isAlive()) {
        if (wolf != null) {
          // Fallen: back in 15 s
          spirit.wolf = undefined;
          spirit.back = this.cooldown;
          hero.startAbilityCooldown(
            weaponDummyAbilityIds[weaponIndex],
            this.cooldown,
          );
          // (counted down from the next tick: back as the icon's cooldown ends)
          return;
        }
        spirit.back -= 0.5;
        if (spirit.back <= 0) this.call(owner, hero, spirit);
        return;
      }

      const dx = wolf.x - hero.x;
      const dy = wolf.y - hero.y;
      const d = dx * dx + dy * dy;
      spirit.link -= 0.5;
      if (spirit.link <= 0 && d <= 900 * 900) {
        // (cast by a dummy at the wolf, a new one each time, so the order
        // never meets the spell's cooldown)
        const dummy = Unit.create(owner, this.dummyUnitTypeId, wolf.x, wolf.y);
        dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
        dummy.addAbility(this.linkAbilityId);
        if (dummy.issueTargetOrder(OrderId.Spiritlink, hero)) {
          spirit.link = this.cooldown;
          hero.startAbilityCooldown(
            weaponDummyAbilityIds[weaponIndex],
            this.cooldown,
          );
        }
      }
      if (d > 600 * 600) {
        wolf.issueOrderAt(OrderId.Move, hero.x, hero.y);
      } else if (wolf.currentOrder === 0) {
        const prey = this.nearest(wolf, hero, owner);
        if (prey != null) wolf.issueTargetOrder(OrderId.Attack, prey);
        else if (d > 300 * 300) {
          wolf.issueOrderAt(OrderId.Attack, hero.x, hero.y);
        }
      }
    };
    tick();
    spirit.timer.start(0.5, true, tick);
  }

  public onDrop(
    vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const spirit = this.spirits.get(itemId);
    this.spirits.delete(itemId);
    if (spirit == null) return;
    TimerUtils.releaseTimer(spirit.timer);
    const { wolf } = spirit;
    if (wolf == null) return;
    if (wolf.isAlive()) {
      wolf.kill();
    } else {
      // Fallen since the last tick: its 15 s on the icon, as the tick would
      // have put it, to be kept through the drop
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
    }
  }

  // The visible enemy ground unit within 600 of the hero nearest to from
  private nearest(from: Unit, hero: Unit, owner: MapPlayer): Unit | undefined {
    let best: Unit | undefined;
    let nearest = Infinity;
    const at = Point.create(hero.x, hero.y);
    const grp = Group.fromRange(600, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      const dx = u.x - from.x;
      const dy = u.y - from.y;
      if (dx * dx + dy * dy < nearest) {
        best = u;
        nearest = dx * dx + dy * dy;
      }
    });
    grp.destroy();
    at.destroy();
    return best;
  }

  // The wolf comes, 150 from the hero, on the side of the nearest enemy
  private call(owner: MapPlayer, hero: Unit, spirit: Spirit): void {
    const enemy = this.nearest(hero, hero, owner);
    const radians =
      enemy != null
        ? Math.atan2(enemy.y - hero.y, enemy.x - hero.x)
        : RandomNumberGenerator.random(0, 359) * MULT;
    const x = hero.x + 150 * Math.cos(radians);
    const y = hero.y + 150 * Math.sin(radians);
    Effect.create(
      "Abilities/Spells/Orc/FeralSpirit/feralspirittarget.mdl",
      x,
      y,
    ).destroy();
    spirit.wolf = Unit.create(owner, this.wolfUnitTypeId, x, y, radians / MULT);
    spirit.link = 1;
  }
}
