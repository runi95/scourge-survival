import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Vortex {
  timer: Timer;
  effect: Effect;
}

export class VortexTrap extends WeaponUpgradeRecipe {
  public readonly cooldown = 40;
  public readonly itemTypeId = FourCC("I01S");
  public readonly merchantItemTypeId = FourCC("I01T");
  public readonly recipe: number[] = [FourCC("I00X"), FourCC("I00X")];

  private readonly timers = new Map<number, Timer>();
  private readonly vortices = new Map<number, Vortex>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const open = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.open(vehicle, owner, itemId);
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, open);
    open();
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
    this.close(itemId);
  }

  // A vortex 400 around where the hero stands, for 10 s. Enemy ground units
  // in it keep moving under their own orders, but are swept round it
  // clockwise (240 a second near the middle, 80 at the edge, at most 3
  // radians a second) and drawn in (60 a second), so a unit that walks fast
  // enough gets through. Every 0.25 s it hurts each of them, the more the
  // closer to the middle: 160 a second there, 20 at the edge.
  private open(vehicle: Vehicle, owner: MapPlayer, itemId: number) {
    this.close(itemId);

    const { x, y } = vehicle.unit;
    const effect = Effect.create("war3mapImported/VortexTrap.mdx", x, y);
    effect.playAnimation(ANIM_TYPE_BIRTH);
    const vortex: Vortex = { timer: TimerUtils.newTimer(), effect };
    this.vortices.set(itemId, vortex);

    const step = 0.03125;
    let ticks = 0;
    vortex.timer.start(step, true, () => {
      ticks++;
      // Birth is 0.3 s long
      if (ticks === 10) effect.playAnimation(ANIM_TYPE_STAND);

      for (const u of this.getEnemies(owner, x, y, 400)) {
        const dx = u.x - x;
        const dy = u.y - y;
        const r = Math.sqrt(dx * dx + dy * dy);
        const close = 1 - Math.min(r, 400) / 400;

        if (r > 1) {
          const ux = dx / r;
          const uy = dy / r;
          const around = Math.min(80 + 160 * close, 3 * r) * step;
          const inward = Math.min(60 * step, r);
          const nx = u.x + around * uy - inward * ux;
          const ny = u.y - around * ux - inward * uy;
          // (IsTerrainPathable is true where it is not)
          if (!IsTerrainPathable(nx, ny, PATHING_TYPE_WALKABILITY)) {
            u.x = nx;
            u.y = ny;
          }
        }

        if (ticks % 8 === 0) {
          vehicle.unit.damageTarget(
            u.handle,
            (20 + 200 * close) * 0.25,
            false,
            false,
            ATTACK_TYPE_NORMAL,
            DAMAGE_TYPE_MAGIC,
            WEAPON_TYPE_WHOKNOWS,
          );
        }
      }

      if (ticks >= 320) this.close(itemId);
    });
  }

  private close(itemId: number) {
    const vortex = this.vortices.get(itemId);
    this.vortices.delete(itemId);
    if (vortex == null) return;
    TimerUtils.releaseTimer(vortex.timer);
    // (plays its Death)
    vortex.effect.destroy();
  }

  private getEnemies(
    owner: MapPlayer,
    x: number,
    y: number,
    radius: number,
  ): Unit[] {
    const enemies: Unit[] = [];
    const loc = Point.create(x, y);
    const grp = Group.fromRange(radius, loc);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();
    loc.destroy();

    return enemies;
  }
}
