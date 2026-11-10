import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Vine {
  // The enemy it holds, dragged in or under the blades
  enemy: Unit | undefined;
  rope: lightning | undefined;
  // Seconds it has held it under the blades
  chewed: number;
}

interface Chipper {
  unit: Unit | undefined;
  vines: Vine[];
  // Enemies thrown back out, and until when the vines leave them alone
  spat: Map<Unit, number>;
  time: number;
  timers: Timer[];
}

// Every 20 seconds a wood chipper (n026) on walkable ground 250 from the
// hero, replacing the last one. Each of its 2 vines seizes the nearest enemy
// ground unit within 500 of the chipper (paused), drags it in at 500 a
// second and holds it under the blades: 20 every 0.25 s for up to 3 s. Then
// it is thrown out 200 away, safe from the vines for 3 s
export class WoodChipper extends WeaponUpgradeRecipe {
  public readonly cooldown = 20;
  public readonly itemTypeId = FourCC("I0CO");
  public readonly merchantItemTypeId = FourCC("I0CP");
  public readonly recipe: number[] = [FourCC("I00O"), FourCC("I05P")];

  private readonly chippers = new Map<number, Chipper>();
  private readonly chipperUnitId: number = FourCC("n026");
  // Every enemy a vine holds, so no two vines take the same one
  private readonly held = new Set<Unit>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const chipper: Chipper = {
      unit: undefined,
      vines: [
        { enemy: undefined, rope: undefined, chewed: 0 },
        { enemy: undefined, rope: undefined, chewed: 0 },
      ],
      spat: new Map<Unit, number>(),
      time: 0,
      timers: [],
    };
    this.chippers.set(itemId, chipper);

    const setUp = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.takeDown(chipper);
      const start = RandomNumberGenerator.random(0, 359);
      let x = hero.x;
      let y = hero.y;
      for (let i = 0; i < 12; i++) {
        const radians = (start + 30 * i) * MULT;
        x = hero.x + 250 * Math.cos(radians);
        y = hero.y + 250 * Math.sin(radians);
        if (!IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)) break;
      }
      chipper.unit = Unit.create(owner, this.chipperUnitId, x, y, 270);
    };
    setUp();
    const build = TimerUtils.newTimer();
    build.start(this.cooldown, true, setUp);

    const work = TimerUtils.newTimer();
    work.start(0.05, true, () => {
      if (chipper.unit == null) return;
      chipper.time += 0.05;
      // Every 0.25 s
      const bite =
        Math.floor(chipper.time * 4) != Math.floor((chipper.time - 0.05) * 4);
      for (const vine of chipper.vines) {
        this.pull(vehicle.unit, owner, chipper, vine, bite);
      }
    });
    chipper.timers.push(build, work);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const chipper = this.chippers.get(itemId);
    this.chippers.delete(itemId);
    if (chipper == null) return;
    for (const t of chipper.timers) TimerUtils.releaseTimer(t);
    this.takeDown(chipper);
  }

  private takeDown(chipper: Chipper) {
    for (const vine of chipper.vines) this.release(vine);
    chipper.spat.clear();
    chipper.unit?.destroy();
    chipper.unit = undefined;
  }

  private release(vine: Vine) {
    if (vine.rope != null) DestroyLightning(vine.rope);
    vine.rope = undefined;
    if (vine.enemy != null) {
      this.held.delete(vine.enemy);
      BlzPauseUnitEx(vine.enemy.handle, false);
    }
    vine.enemy = undefined;
    vine.chewed = 0;
  }

  private pull(
    hero: Unit,
    owner: MapPlayer,
    chipper: Chipper,
    vine: Vine,
    bite: boolean,
  ) {
    const cx = chipper.unit.x;
    const cy = chipper.unit.y;
    if (vine.enemy == null) {
      const enemy = this.nearest(owner, chipper);
      if (enemy == null) return;
      vine.enemy = enemy;
      this.held.add(enemy);
      BlzPauseUnitEx(enemy.handle, true);
      vine.rope = AddLightningEx(
        "LEAS",
        false,
        cx,
        cy,
        60,
        enemy.x,
        enemy.y,
        60,
      );
      return;
    }

    const { enemy } = vine;
    if (!enemy.isAlive()) {
      this.release(vine);
      return;
    }
    const dx = cx - enemy.x;
    const dy = cy - enemy.y;
    const d = Math.sqrt(dx * dx + dy * dy);
    if (d > 80) {
      enemy.x += (25 * dx) / d;
      enemy.y += (25 * dy) / d;
      MoveLightningEx(vine.rope, false, cx, cy, 60, enemy.x, enemy.y, 60);
      return;
    }

    vine.chewed += 0.05;
    if (bite) {
      Effect.create(
        "Objects/Spawnmodels/Critters/Little_Blood/LittleBloodExplosion.mdl",
        enemy.x,
        enemy.y,
      ).destroy();
      hero.damageTarget(
        enemy.handle,
        20,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    }
    if (vine.chewed < 3) return;

    // Thrown back out, away from the hero's side of the chipper
    const out = Atan2(cy - hero.y, cx - hero.x);
    this.release(vine);
    chipper.spat.set(enemy, chipper.time + 3);
    if (!enemy.isAlive()) return;
    const x = cx + 200 * Math.cos(out);
    const y = cy + 200 * Math.sin(out);
    if (!IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)) {
      enemy.x = x;
      enemy.y = y;
    }
  }

  private nearest(owner: MapPlayer, chipper: Chipper): Unit | undefined {
    const cx = chipper.unit.x;
    const cy = chipper.unit.y;
    let target: Unit | undefined;
    let nearest = 0;
    const at = Point.create(cx, cy);
    const grp = Group.fromRange(500, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;
      if (this.held.has(u)) return;
      const until = chipper.spat.get(u);
      if (until != null) {
        if (until > chipper.time) return;
        chipper.spat.delete(u);
      }

      const d = (u.x - cx) ** 2 + (u.y - cy) ** 2;
      if (target == null || d < nearest) {
        target = u;
        nearest = d;
      }
    });
    grp.destroy();
    at.destroy();
    return target;
  }
}
