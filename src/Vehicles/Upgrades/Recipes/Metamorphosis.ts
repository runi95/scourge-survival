import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Group } from "../../../Utility/Group";

interface Show {
  unit: Unit;
  // The hero he came to help: he fights the enemies around it
  hero: Unit;
  timer: Timer;
  // Tenths of a second since he appeared
  tick: number;
  // Whether he has been in his demon form, and when he started to leave
  demon: boolean;
  leaving: number | undefined;
}

// Illidan + Illidan: on purchase and every 60 seconds Illidan (e00B, as the
// base weapon's) comes to fight in the middle of the largest group of enemy
// ground units near the hero: on the enemy ground unit within 900 with the
// most enemy ground units within 300 of it. With none in range he waits,
// looking again every second. His show, in tenths of a second:
//   0 - 6    fades in through a fel portal (Dark Portal's art)
//   6 - 18   channels (Spell Channel)
//   18       turns Immolation on (A06K: 40 a second to every enemy unit
//            within 250, draining no mana) and fights
//   118      casts Metamorphosis (A06L): his demon form (e00C, the model's
//            alternate animations: a chaos attack, 61 - 72, range 250 so he
//            stays among the enemies, that splashes, and a hotter
//            Immolation, A06O: 80 a second within 300) for 20 s, Immolation
//            turned on again once he has morphed; then he turns back
//   once he is back (or at 420 at the latest) he dissipates and fades out
//   over 1 s, and is removed
// While he fights he is sent, whenever he is idle, to attack the largest
// group within 900 of the hero, and back to the hero when he is more than
// 900 from it
export class Metamorphosis extends WeaponUpgradeRecipe {
  public readonly cooldown = 60;
  public readonly itemTypeId = FourCC("I0FU");
  public readonly merchantItemTypeId = FourCC("I0FV");
  public readonly recipe: number[] = [FourCC("I0FD"), FourCC("I0FD")];

  private readonly timers = new Map<number, Timer>();
  private readonly shows = new Map<number, Show[]>();
  private readonly illidanUnitTypeId: number = FourCC("e00B");
  private readonly demonUnitTypeId: number = FourCC("e00C");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const shows: Show[] = [];
    this.shows.set(itemId, shows);

    // Seconds until the next Illidan may come
    let wait = 0;
    const tick = () => {
      if (wait > 0) {
        wait -= 1;
        return;
      }

      const hero = vehicle.unit;
      const target = this.largestGroup(hero.x, hero.y, 900, owner);
      if (target == null) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      wait = this.cooldown - 1;
      this.appear(owner, hero, target, shows);
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    // Not inside the pickup event
    t.start(0, false, () => {
      tick();
      t.start(1, true, tick);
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

    const shows = this.shows.get(itemId);
    this.shows.delete(itemId);
    if (shows == null) return;
    for (const show of [...shows]) this.end(show, shows);
  }

  private appear(owner: MapPlayer, hero: Unit, target: Unit, shows: Show[]) {
    const { x, y } = target;
    // Facing the hero he came to help
    const facing = Math.atan2(hero.y - y, hero.x - x) * bj_RADTODEG;
    Effect.create(
      "Abilities/Spells/Demon/DarkPortal/DarkPortalTarget.mdl",
      x,
      y,
    ).destroy();
    const unit = Unit.create(owner, this.illidanUnitTypeId, x, y, facing);
    unit.setVertexColor(255, 255, 255, 0);

    const show: Show = {
      unit,
      hero,
      timer: TimerUtils.newTimer(),
      tick: 0,
      demon: false,
      leaving: undefined,
    };
    shows.push(show);
    show.timer.start(0.1, true, () => this.step(show, owner, shows));
  }

  private step(show: Show, owner: MapPlayer, shows: Show[]) {
    show.tick++;
    const { unit, hero, tick } = show;

    if (show.leaving != null) {
      const gone = tick - show.leaving;
      unit.setVertexColor(
        255,
        255,
        255,
        Math.max(0, Math.floor((255 * (10 - gone)) / 10)),
      );
      if (gone >= 10) this.end(show, shows);
      return;
    }

    if (tick <= 6) {
      unit.setVertexColor(255, 255, 255, Math.floor((255 * tick) / 6));
    }
    if (tick === 6) {
      unit.setAnimation("spell channel");
      unit.queueAnimation("stand ready");
    }
    if (tick === 18) unit.issueImmediateOrder(OrderId.Immolation);
    if (tick === 118) unit.issueImmediateOrder(OrderId.Metamorphosis);

    // In his demon form, and back from it
    const type = unit.typeId;
    if (!show.demon && type === this.demonUnitTypeId) {
      show.demon = true;
      unit.issueImmediateOrder(OrderId.Immolation);
    } else if ((show.demon && type === this.illidanUnitTypeId) || tick >= 420) {
      show.leaving = tick;
      unit.issueImmediateOrder(OrderId.Stop);
      unit.setAnimation("dissipate");
      return;
    }

    // Fighting: every second, idle ones sent at the enemies round the hero
    if (tick > 18 && tick % 10 === 0) {
      const dx = unit.x - hero.x;
      const dy = unit.y - hero.y;
      if (dx * dx + dy * dy > 900 * 900) {
        unit.issueOrderAt(OrderId.Move, hero.x, hero.y);
      } else if (unit.currentOrder === 0) {
        const next = this.largestGroup(hero.x, hero.y, 900, owner);
        if (next != null) unit.issueOrderAt(OrderId.Attack, next.x, next.y);
      }
    }
  }

  private end(show: Show, shows: Show[]) {
    TimerUtils.releaseTimer(show.timer);
    show.unit.destroy();
    const i = shows.indexOf(show);
    if (i >= 0) shows.splice(i, 1);
  }

  // The enemy ground unit within range of (x, y) with the most enemy ground
  // units within 300 of it, or undefined when there is none
  private largestGroup(
    x: number,
    y: number,
    range: number,
    owner: MapPlayer,
  ): Unit | undefined {
    const enemies = this.enemies(x, y, range, owner);
    let best: Unit | undefined;
    let most = 0;
    for (const u of enemies) {
      let around = 0;
      for (const v of enemies) {
        const dx = v.x - u.x;
        const dy = v.y - u.y;
        if (dx * dx + dy * dy <= 300 * 300) around++;
      }
      if (around > most) {
        best = u;
        most = around;
      }
    }
    return best;
  }

  // The visible enemy ground units within range of (x, y)
  private enemies(x: number, y: number, range: number, owner: MapPlayer) {
    const enemies: Unit[] = [];
    const at = Point.create(x, y);
    const grp = Group.fromRange(range, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      enemies.push(u);
    });
    grp.destroy();
    at.destroy();
    return enemies;
  }
}
