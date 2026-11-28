import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Group } from "../../../../Utility/Group";
import { Race } from "../../../../Game/Race";
import { AreaBurn } from "../../../../Utility/AreaBurn";

interface Show {
  unit: Unit;
  // The hero he came to help: he fights the enemies around it
  hero: Unit;
  timer: Timer;
  // Tenths of a second since he appeared
  tick: number;
  // His Immolation's burn, once it is on
  burn: AreaBurn | undefined;
}

// On purchase and every 60 seconds Illidan (e00B: a Grunt with the TFT
// Illidan's model, invulnerable and with Locust, 46 - 57 melee) comes to
// fight in the middle of the largest group of enemy ground units near the
// hero: on the enemy ground unit within 900 with the most enemy ground units
// within 300 of it. With none in range he waits, looking again every second.
// His show, in tenths of a second:
//   0 - 6     fades in through a fel portal (Dark Portal's art)
//   6 - 18    channels (Spell Channel)
//   18        turns Immolation on and fights: 85 a second to every enemy
//             unit within 250 (an AreaBurn, so two Illidans' burns add up;
//             his Immolation, A06K, drains no mana and only shows the fire)
//   218       dissipates, fading out over 1 s, and is removed
// While he fights he is sent, whenever he is idle, to attack the largest
// group within 900 of the hero, and back to the hero when he is more than
// 900 from it. Illidan + Illidan makes Metamorphosis, where he also turns
// into a demon
export class Illidan extends WeaponUpgrade {
  public readonly name = "Illidan";
  public readonly rarity = VehicleUpgradeRarity.LEGENDARY;
  public readonly race = Race.NIGHT_ELF;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNEvilIllidan.blp";
  public readonly cost = 500;
  public readonly cooldown = 60;
  public readonly itemTypeId = FourCC("I0FD");
  public readonly description = (
    _level: number,
  ) => `Every 60 seconds Illidan comes to fight among the largest group of enemy units near your hero. Wreathed in flames that burn every enemy around him, he cuts into them with his warglaives for 20 seconds.

Damage (burn): |cffffcc0085 per second|r
Damage (warglaives): |cffffcc0046 - 57|r
Cooldown: |cffffcc0060s|r
Area of effect (burn): |cffffcc00250|r
Duration: |cffffcc0020s|r
Targets: |cffffcc00ground only!|r (warglaives), |cffffcc00air & ground|r (burn)
Damage type: |cffffcc00spell|r (burn), |cffffcc00normal|r (warglaives)`;

  private readonly timers = new Map<number, Timer>();
  private readonly shows = new Map<number, Show[]>();
  private readonly illidanUnitTypeId: number = FourCC("e00B");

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
      burn: undefined,
    };
    shows.push(show);
    show.timer.start(0.1, true, () => this.step(show, owner, shows));
  }

  private step(show: Show, owner: MapPlayer, shows: Show[]) {
    show.tick++;
    const { unit, hero, tick } = show;

    if (tick > 218) {
      unit.setVertexColor(
        255,
        255,
        255,
        Math.max(0, Math.floor((255 * (228 - tick)) / 10)),
      );
      if (tick >= 228) this.end(show, shows);
      return;
    }
    if (tick === 218) {
      unit.issueImmediateOrder(OrderId.Stop);
      unit.setAnimation("dissipate");
      return;
    }

    if (tick <= 6) {
      unit.setVertexColor(255, 255, 255, Math.floor((255 * tick) / 6));
    }
    if (tick === 6) {
      unit.setAnimation("spell channel");
      unit.queueAnimation("stand ready");
    }
    if (tick === 18) {
      unit.issueImmediateOrder(OrderId.Immolation);
      show.burn = AreaBurn.start({
        source: unit,
        around: unit,
        rings: [{ radius: 250, damage: 85 }],
        every: 1,
        air: true,
        ground: true,
      });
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
    show.burn?.stop();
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
