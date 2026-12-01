import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Wheel {
  spokes: Effect[][];
  // Degrees
  angle: number;
  // Wheel time of each spoke's last scorch, and seconds left burning
  scorched: Map<Unit, number>[];
  burning: Map<Unit, number>;
  time: number;
  timer: Timer;
}

export class Firewheel extends WeaponUpgradeRecipe {
  public readonly cooldown = 1;
  public readonly itemTypeId = FourCC("I0CI");
  public readonly merchantItemTypeId = FourCC("I0CJ");
  public readonly recipe: number[] = [];

  private readonly wheels = new Map<number, Wheel>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const wheel: Wheel = {
      spokes: [],
      angle: 0,
      scorched: [new Map<Unit, number>(), new Map(), new Map()],
      burning: new Map<Unit, number>(),
      time: 0,
      timer: TimerUtils.newTimer(),
    };
    this.wheels.set(itemId, wheel);
    for (let i = 0; i < 3; i++) {
      const spoke: Effect[] = [];
      for (let j = 0; j < 5; j++) {
        spoke.push(
          Effect.create(
            "Abilities/Weapons/FireBallMissile/FireBallMissile.mdl",
            vehicle.unit.x,
            vehicle.unit.y,
          ),
        );
      }
      wheel.spokes.push(spoke);
    }

    wheel.timer.start(0.05, true, () => {
      const hero = vehicle.unit;
      wheel.time += 0.05;
      // 120 degrees a cooldown
      wheel.angle = (wheel.angle + 6 / this.cooldown) % 360;
      wheel.spokes.forEach((spoke, i) => {
        const radians = (wheel.angle + 120 * i) * MULT;
        spoke.forEach((part, j) => {
          part.x = hero.x + (80 + 80 * j) * Math.cos(radians);
          part.y = hero.y + (80 + 80 * j) * Math.sin(radians);
          part.z = 60;
          part.setYaw(radians + Math.PI / 2);
        });
      });

      const grp = Group.fromRange(400, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        const at = Atan2(u.y - hero.y, u.x - hero.x) / MULT;
        for (let i = 0; i < 3; i++) {
          // How far the spoke is past the enemy, 0 - 360
          const past = (((wheel.angle + 120 * i - at) % 360) + 360) % 360;
          if (past > 12) continue;
          const last = wheel.scorched[i].get(u);
          if (last != null && wheel.time - last < this.cooldown) continue;

          wheel.scorched[i].set(u, wheel.time);
          wheel.burning.set(u, 2);
          Effect.createAttachment(
            "Abilities/Spells/Other/ImmolationRed/ImmolationRedDamage.mdl",
            u,
            "chest",
          ).destroy();
          hero.damageTarget(
            u.handle,
            40,
            false,
            false,
            ATTACK_TYPE_NORMAL,
            DAMAGE_TYPE_MAGIC,
            WEAPON_TYPE_WHOKNOWS,
          );
        }
      });
      grp.destroy();

      // Twice a second
      if (Math.floor(wheel.time * 2) == Math.floor((wheel.time - 0.05) * 2)) {
        return;
      }
      for (const [u, seconds] of wheel.burning) {
        if (seconds <= 0 || !u.isAlive()) {
          wheel.burning.delete(u);
          for (const scorched of wheel.scorched) scorched.delete(u);
          continue;
        }
        wheel.burning.set(u, seconds - 0.5);
        hero.damageTarget(
          u.handle,
          10,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_FIRE,
          WEAPON_TYPE_WHOKNOWS,
        );
      }
    });
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const wheel = this.wheels.get(itemId);
    this.wheels.delete(itemId);
    if (wheel == null) return;
    TimerUtils.releaseTimer(wheel.timer);
    for (const spoke of wheel.spokes) {
      for (const part of spoke) part.destroy();
    }
  }
}
