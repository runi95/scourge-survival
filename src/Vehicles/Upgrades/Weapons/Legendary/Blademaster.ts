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
}

// On purchase and every 60 seconds a Blademaster (o00F: a Grunt with the
// Blademaster's model, invulnerable and with Locust, 50 - 60 every 1.0 s and
// A06P: a 25 % chance to strike for 4 times that) appears in the middle of
// the largest group of enemy ground units near the hero: on the enemy ground
// unit within 900 with the most enemy ground units within 300 of it. With
// none in range he waits, looking again every second. His show, in tenths of
// a second:
//   0 - 5     fades in (Mirror Image's art), acquiring nothing
//   5         Attack Slam
//   10        the slam lands: War Stomp's art, 300 to every enemy ground unit
//             within 300
//   16        fights: whenever he is idle he is sent to attack the largest
//             group within 900 of the hero, and back to the hero when he is
//             more than 900 from it
//   216       stops and cheers (Stand Victory)
//   236       dissipates, fading out over 1 s, and is removed
// Blademaster + Blademaster makes Bladestorm, where he spins through the
// enemies instead
export class Blademaster extends WeaponUpgrade {
  public readonly name = "Blademaster";
  public readonly rarity = VehicleUpgradeRarity.LEGENDARY;
  public readonly race = Race.ORC;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNHeroBlademaster.blp";
  public readonly cost = 500;
  public readonly cooldown = 60;
  public readonly itemTypeId = FourCC("I0FA");
  public readonly description = (
    _level: number,
  ) => `Every 60 seconds a Blademaster appears among the largest group of enemy ground units near your hero. He slams his sword into the ground, hurting every enemy ground unit around him, then cuts into them for 20 seconds, his blows sometimes striking for four times their damage.

Damage: |cffffcc00300|r (slam) + |cffffcc0050 - 60|r (sword)
Critical strike: |cffffcc0025%|r chance for |cffffcc004x|r damage
Cooldown: |cffffcc0060s|r
Range: |cffffcc00900|r
Area of effect: |cffffcc00300|r (slam)
Duration: |cffffcc0020s|r
Targets: |cffffcc00ground only!|r
Damage type: |cffffcc00spell|r (slam), |cffffcc00normal|r (sword)`;

  private readonly timers = new Map<number, Timer>();
  private readonly shows = new Map<number, Show[]>();
  private readonly blademasterUnitTypeId: number = FourCC("o00F");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const shows: Show[] = [];
    this.shows.set(itemId, shows);

    // Seconds until the next Blademaster may come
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
      "Abilities/Spells/Orc/MirrorImage/MirrorImageCaster.mdl",
      x,
      y,
    ).destroy();
    const unit = Unit.create(owner, this.blademasterUnitTypeId, x, y, facing);
    unit.acquireRange = 0;
    unit.setVertexColor(255, 255, 255, 0);

    const show: Show = { unit, hero, timer: TimerUtils.newTimer(), tick: 0 };
    shows.push(show);
    show.timer.start(0.1, true, () => this.step(show, owner, shows));
  }

  private step(show: Show, owner: MapPlayer, shows: Show[]) {
    show.tick++;
    const { unit, hero, tick } = show;

    if (tick <= 5) {
      unit.setVertexColor(255, 255, 255, Math.floor((255 * tick) / 5));
    }
    if (tick === 5) {
      unit.setAnimation("attack slam");
      unit.queueAnimation("stand ready");
    }
    if (tick === 10) {
      Effect.create(
        "Abilities/Spells/Orc/WarStomp/WarStompCaster.mdl",
        unit.x,
        unit.y,
      ).destroy();
      for (const u of this.enemies(unit.x, unit.y, 300, owner)) {
        unit.damageTarget(
          u.handle,
          300,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      }
    }
    if (tick === 16) unit.acquireRange = 500;
    // Fighting: every second, sent at the enemies round the hero when idle
    if (tick >= 16 && tick < 216 && (tick - 16) % 10 === 0) {
      const dx = unit.x - hero.x;
      const dy = unit.y - hero.y;
      if (dx * dx + dy * dy > 900 * 900) {
        unit.issueOrderAt(OrderId.Move, hero.x, hero.y);
      } else if (unit.currentOrder === 0) {
        const next = this.largestGroup(hero.x, hero.y, 900, owner);
        if (next != null) unit.issueOrderAt(OrderId.Attack, next.x, next.y);
      }
    }
    if (tick === 216) {
      unit.acquireRange = 0;
      unit.issueImmediateOrder(OrderId.Stop);
      unit.setAnimation("stand victory");
      unit.queueAnimation("stand");
    }
    if (tick === 236) {
      unit.setAnimation("dissipate");
    }
    if (tick > 236) {
      unit.setVertexColor(
        255,
        255,
        255,
        Math.max(0, Math.floor((255 * (246 - tick)) / 10)),
      );
    }
    if (tick >= 246) this.end(show, shows);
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
