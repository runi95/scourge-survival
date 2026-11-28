import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../Utility/Globals";
import { Group } from "../../../Utility/Group";
import { SpellFlames } from "../../../Utility/SpellFlames";

interface Flight {
  phoenix: Unit | undefined;
  // Seconds into the 12 s cycle
  second: number;
  timer: Timer;
}

// Flame Strike + Phoenix: Phoenix's phoenix (h005, the same unit: 61 - 75
// magic splash, Phoenix Fire), but every 12 s and for 9 s: at once when
// picked up and every 12 s after it appears within 250 of the hero and every
// 2 s attack-moves to a spot within 250 of the hero (moves there when it is
// 1000 or more away), as Phoenix's. When its 9 s are up it dives: the unit
// gives way to its model (units/human/phoenix/phoenix.mdl as an effect, at
// its place, height and size) that climbs 250 in 0.4 s, then dives nose first in
// 0.6 s at the enemy ground unit within 800 of it with the most enemy ground
// units within 200 of it (any enemy unit's spot without one; straight down
// with none). As it starts to climb a dummy casts Flame Strike (A077, the
// Flame Strike weapon's A02V, as SpellFlames: once its 0.8 s channel has run
// its course 55 every 0.33 s for 2.67 s, at most 200 a pulse, then 30 a
// second till 4 s, within 200, added to any other Flame Strike's; the ability
// deals nothing and only shows the flames) there, so its runes mark the spot
// and its pillar comes down (1.03 s) as the bird crashes (1 s): a fiery
// explosion (the Firelord's death) that deals 450 from the hero to every
// enemy unit within 250, air ones too
export class PhoenixDive extends WeaponUpgradeRecipe {
  public readonly cooldown = 12;
  public readonly itemTypeId = FourCC("I0G6");
  public readonly merchantItemTypeId = FourCC("I0G7");
  public readonly recipe: number[] = [FourCC("I035"), FourCC("I01E")];

  private readonly flights = new Map<number, Flight>();
  private readonly phoenixUnitTypeId: number = FourCC("h005");
  private readonly dummyUnitTypeId: number = FourCC("u000");
  private readonly flameStrikeAbilityId: number = FourCC("A077");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const flight: Flight = {
      phoenix: undefined,
      second: 0,
      timer: TimerUtils.newTimer(),
    };
    this.flights.set(itemId, flight);

    const tick = () => {
      const second = flight.second;
      flight.second = second >= this.cooldown - 1 ? 0 : second + 1;
      const hero = vehicle.unit;

      if (second === 0) {
        const phoenix = Unit.create(
          owner,
          this.phoenixUnitTypeId,
          hero.x + RandomNumberGenerator.random(-250, 250),
          hero.y + RandomNumberGenerator.random(-250, 250),
        );
        phoenix.issueTargetOrder(OrderId.Patrol, hero);
        flight.phoenix = phoenix;
        hero.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
        return;
      }

      const phoenix = flight.phoenix;
      if (phoenix == null) return;
      if (second === 9) {
        flight.phoenix = undefined;
        this.dive(vehicle, owner, phoenix);
        return;
      }
      if (second % 2 !== 0) return;

      const x = hero.x + RandomNumberGenerator.random(-250, 250);
      const y = hero.y + RandomNumberGenerator.random(-250, 250);
      const dx = phoenix.x - hero.x;
      const dy = phoenix.y - hero.y;
      if (dx * dx + dy * dy < 1000 * 1000) {
        phoenix.issueOrderAt(OrderId.Attack, x, y);
      } else {
        phoenix.issueOrderAt(OrderId.Move, x, y);
      }
    };
    flight.timer.start(1, true, tick);
    tick();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const flight = this.flights.get(itemId);
    this.flights.delete(itemId);
    if (flight == null) return;
    TimerUtils.releaseTimer(flight.timer);
    flight.phoenix?.destroy();
  }

  // The phoenix's last flight, in steps of 0.025 s: 16 climbing, 24 diving
  private dive(vehicle: Vehicle, owner: MapPlayer, phoenix: Unit): void {
    const ground = Point.create(phoenix.x, phoenix.y);
    const x0 = phoenix.x;
    const y0 = phoenix.y;
    const z0 = ground.z + phoenix.getflyHeight();
    const target = this.largestGroup(x0, y0, owner);
    const tx = target != null ? target.x : x0;
    const ty = target != null ? target.y : y0;
    ground.setPosition(tx, ty);
    const tz = ground.z + 20;
    ground.destroy();
    const yaw =
      tx !== x0 || ty !== y0
        ? Math.atan2(ty - y0, tx - x0)
        : phoenix.facing * bj_DEGTORAD;
    phoenix.destroy();

    // The pillar to meet it
    const dummy = Unit.create(owner, this.dummyUnitTypeId, tx, ty);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 8);
    dummy.addAbility(this.flameStrikeAbilityId);
    SpellFlames.cast(dummy, OrderId.Flamestrike, tx, ty, {
      damage: 55,
      every: 0.33,
      fullTime: 2.67,
      halfDamage: 30,
      halfEvery: 1,
      duration: 4,
      radius: 200,
      cap: 200,
      air: false,
      ground: true,
    });

    const bird = Effect.create("units/human/phoenix/phoenix.mdl", x0, y0);
    bird.playAnimation(ANIM_TYPE_WALK);
    bird.scale = 0.5;
    bird.setPosition(x0, y0, z0);
    bird.setOrientation(yaw, 0, 0);

    // The climb's top, a little back from the target
    const x1 = x0 - 60 * Math.cos(yaw);
    const y1 = y0 - 60 * Math.sin(yaw);
    const z1 = z0 + 250;
    const horizontal = Math.sqrt((tx - x1) * (tx - x1) + (ty - y1) * (ty - y1));
    const steep = Math.atan2(z1 - tz, horizontal);

    let step = 0;
    const t = TimerUtils.newTimer();
    t.start(0.025, true, () => {
      step++;
      if (step <= 16) {
        // Up, slowing, nose up
        const k = step / 16;
        const ease = 1 - (1 - k) * (1 - k);
        bird.setPosition(
          x0 + (x1 - x0) * ease,
          y0 + (y1 - y0) * ease,
          z0 + (z1 - z0) * ease,
        );
        bird.setOrientation(yaw, -0.6 * Math.sin(Math.PI * k), 0);
        return;
      }
      if (step < 40) {
        // Down, faster and faster, nose first
        const k = (step - 16) / 24;
        const ease = k * k;
        bird.setPosition(
          x1 + (tx - x1) * ease,
          y1 + (ty - y1) * ease,
          z1 + (tz - z1) * ease,
        );
        bird.setOrientation(yaw, steep * Math.min(1, k * 3), 0);
        return;
      }

      TimerUtils.releaseTimer(t);
      bird.setAlpha(0);
      bird.setTimeScale(0);
      bird.destroy();
      Effect.create(
        "Abilities/Spells/Other/Incinerate/FireLordDeathExplode.mdl",
        tx,
        ty,
      ).destroy();
      for (const u of this.enemies(tx, ty, 250, owner, true)) {
        vehicle.unit.damageTarget(
          u.handle,
          450,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_FIRE,
          WEAPON_TYPE_WHOKNOWS,
        );
      }
    });
  }

  // The enemy ground unit within 800 of (x, y) with the most enemy ground
  // units within 200 of it; without one any enemy unit's spot
  private largestGroup(
    x: number,
    y: number,
    owner: MapPlayer,
  ): Unit | undefined {
    const enemies = this.enemies(x, y, 800, owner, false);
    let best: Unit | undefined;
    let most = 0;
    for (const u of enemies) {
      let around = 0;
      for (const v of enemies) {
        const dx = v.x - u.x;
        const dy = v.y - u.y;
        if (dx * dx + dy * dy <= 200 * 200) around++;
      }
      if (around > most) {
        best = u;
        most = around;
      }
    }
    return best ?? this.enemies(x, y, 800, owner, true)[0];
  }

  // The visible enemy units within range of (x, y), flying ones only with air
  private enemies(
    x: number,
    y: number,
    range: number,
    owner: MapPlayer,
    air: boolean,
  ) {
    const enemies: Unit[] = [];
    const at = Point.create(x, y);
    const grp = Group.fromRange(range, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (!air && u.isUnitType(UNIT_TYPE_FLYING)) return;

      enemies.push(u);
    });
    grp.destroy();
    at.destroy();
    return enemies;
  }
}
