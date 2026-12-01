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
  // Countdowns in seconds
  back: number;
  link: number;
}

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
          spirit.wolf = undefined;
          spirit.back = this.cooldown;
          hero.startAbilityCooldown(
            weaponDummyAbilityIds[weaponIndex],
            this.cooldown,
          );
          // Counted from the next tick, so it ends with the icon's cooldown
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
        // A new dummy each time, so the order never meets the spell's cooldown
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
      // Fell since the last tick: its wait goes on the icon to last through the drop
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
    }
  }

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
