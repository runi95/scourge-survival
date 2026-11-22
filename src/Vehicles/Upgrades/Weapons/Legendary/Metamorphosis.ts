import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Group } from "../../../../Utility/Group";
import { Race } from "../../../../Game/Race";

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

export class Metamorphosis extends WeaponUpgrade {
  public readonly name = "Metamorphosis";
  public readonly rarity = VehicleUpgradeRarity.LEGENDARY;
  public readonly race = Race.NIGHT_ELF;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNMetamorphosis.blp";
  public readonly cost = 500;
  public readonly cooldown = 60;
  public readonly itemTypeId = FourCC("I0FD");
  public readonly description = (
    _level: number,
  ) => `Every 60 seconds Illidan comes to fight among the largest group of enemy units near your hero. Wreathed in flames that burn every enemy around him, he cuts into them with his warglaives, then turns into a demon for 15 seconds, hurling chaos that splashes around its target.

Damage (burn): |cffffcc0040 per second|r
Damage (warglaives): |cffffcc0046 - 57|r
Damage (demon): |cffffcc0061 - 72|r, splashes
Range (demon): |cffffcc00600|r
Cooldown: |cffffcc0060s|r
Area of effect (burn): |cffffcc00250|r
Duration: |cffffcc0010s|r, then |cffffcc0015s|r as a demon
Targets: |cffffcc00ground only!|r (warglaives), |cffffcc00air & ground|r (burn, demon)
Damage type: |cffffcc00spell|r (burn), |cffffcc00normal|r (warglaives), |cffffcc00chaos|r (demon)`;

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
    } else if ((show.demon && type === this.illidanUnitTypeId) || tick >= 350) {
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
