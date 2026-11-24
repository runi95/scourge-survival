import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../Utility/Globals";
import { Group } from "../../../Utility/Group";

// Blademaster + Earthquake: on purchase and every 20 seconds a dummy at the
// hero channels Earthquake (A06D) on the enemy ground unit within 900 with the
// most enemy ground units within 300 of it, as the base weapon: from 0.5 s on,
// for 8 s, the ground there slows enemy ground units within 300 by 75% and
// every second they take 60 from the hero. Unlike the base weapon, with no
// enemy ground unit in range it tries again every second. On each of those
// seconds the Blademaster (o00F, acquiring nothing) leaps at a random enemy
// ground unit in the quake: he appears 90 from it facing it, unseen, playing
// Attack Slam (1.13 s: he leaves the ground at 0.2 s, is highest at 0.43 s
// and lands his sword at 0.75 s, with the model's critical strike sound). He
// fades in from 0.1 to 0.4 s, in the air; when the sword lands every enemy
// ground unit within 150 of where it lands takes 300 from the hero (a small
// War Stomp), and he fades out over the next 0.25 s and is removed
export class Earthsplitter extends WeaponUpgradeRecipe {
  public readonly cooldown = 20;
  public readonly itemTypeId = FourCC("I0FY");
  public readonly merchantItemTypeId = FourCC("I0FZ");
  public readonly recipe: number[] = [FourCC("I0FA"), FourCC("I0FB")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly earthquakeAbilityId: number = FourCC("A06D");
  private readonly blademasterUnitTypeId: number = FourCC("o00F");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    // Seconds until the next quake may come
    let wait = 0;
    const quake = () => {
      if (wait > 0) {
        wait -= 1;
        return;
      }

      const hero = vehicle.unit;
      const enemies = this.enemies(hero.x, hero.y, 900, owner);
      if (enemies.length === 0) return;

      let target = enemies[0];
      let most = 0;
      for (const u of enemies) {
        let around = 0;
        for (const v of enemies) {
          const dx = v.x - u.x;
          const dy = v.y - u.y;
          if (dx * dx + dy * dy <= 300 * 300) around++;
        }
        if (around > most) {
          target = u;
          most = around;
        }
      }

      const { x, y } = target;
      const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 10);
      dummy.addAbility(this.earthquakeAbilityId);
      if (!dummy.issueOrderAt(OrderId.Earthquake, x, y)) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      wait = this.cooldown - 1;

      let pulses = 0;
      const shake = TimerUtils.newTimer();
      const pulse = () => {
        pulses++;
        const shaken = this.enemies(x, y, 300, owner);
        for (const u of shaken) {
          vehicle.unit.damageTarget(
            u.handle,
            60,
            false,
            false,
            ATTACK_TYPE_NORMAL,
            DAMAGE_TYPE_MAGIC,
            WEAPON_TYPE_WHOKNOWS,
          );
        }
        if (shaken.length > 0) {
          const prey =
            shaken[RandomNumberGenerator.random(0, shaken.length - 1)];
          this.strike(vehicle, owner, prey);
        }
        if (pulses < 8) shake.start(1, false, pulse);
        else TimerUtils.releaseTimer(shake);
      };
      shake.start(0.5, false, pulse);
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(1, true, quake);
    quake();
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

  // The Blademaster's leap at prey, in twentieths of a second (see above)
  private strike(vehicle: Vehicle, owner: MapPlayer, prey: Unit): void {
    const radians = RandomNumberGenerator.random(0, 359) * (Math.PI / 180);
    // Where his sword lands, and where he stands to land it there
    const { x, y } = prey;
    const bx = x + 90 * Math.cos(radians);
    const by = y + 90 * Math.sin(radians);
    const facing = (radians + Math.PI) * bj_RADTODEG;

    const unit = Unit.create(owner, this.blademasterUnitTypeId, bx, by, facing);
    unit.acquireRange = 0;
    unit.setVertexColor(255, 255, 255, 0);
    // (exactly there: placing him would step him around the units in the way)
    unit.x = bx;
    unit.y = by;
    unit.setAnimation("attack slam");
    unit.queueAnimation("stand");

    let tick = 0;
    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      tick++;
      if (tick >= 2 && tick <= 8) {
        unit.setVertexColor(255, 255, 255, Math.floor((255 * (tick - 2)) / 6));
      }
      if (tick === 15) {
        const slam = Effect.create(
          "Abilities/Spells/Orc/WarStomp/WarStompCaster.mdl",
          x,
          y,
        );
        slam.scale = 0.5;
        slam.destroy();
        for (const u of this.enemies(x, y, 150, owner)) {
          vehicle.unit.damageTarget(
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
      if (tick > 15) {
        unit.setVertexColor(
          255,
          255,
          255,
          Math.max(0, Math.floor((255 * (20 - tick)) / 5)),
        );
      }
      if (tick >= 20) {
        TimerUtils.releaseTimer(t);
        unit.destroy();
      }
    });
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
