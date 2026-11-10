import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";

const MULT = Math.PI / 180;

interface Pool {
  // Distance from the crucible: the lava reaches it at that radius
  distance: number;
  x: number;
  y: number;
  lava: Effect | undefined;
  fire: Effect | undefined;
}

// Every 26 seconds (the first one 26 s after the item is picked up, so
// dropping it and picking it up again gives nothing) a crucible (n00Q, 20 s)
// on walkable ground 150 from the hero. Lava spreads around it, 30 further
// every second up to 400, and fire follows it 3 s (one ring of pools) behind.
// The lava cools after 17 s and the fire burns out 3 s later, 6 s before the
// next crucible. Every 0.5 s every enemy ground unit in the lava takes 30 and
// every one in the fire 20 (50 in both). A crucible that is destroyed takes
// its lava and fire with it
export class Crucible extends WeaponUpgradeRecipe {
  public readonly cooldown = 26;
  public readonly itemTypeId = FourCC("I031");
  public readonly merchantItemTypeId = FourCC("I032");
  public readonly recipe: number[] = [FourCC("I00O"), FourCC("I00V")];

  private readonly timers = new Map<number, Timer>();
  private readonly crucibleUnitId: number = FourCC("n00Q");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const tip = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const start = RandomNumberGenerator.random(0, 359);
      let x = hero.x;
      let y = hero.y;
      for (let i = 0; i < 12; i++) {
        const radians = (start + 30 * i) * MULT;
        x = hero.x + 150 * Math.cos(radians);
        y = hero.y + 150 * Math.sin(radians);
        if (!IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)) break;
      }
      const crucible = Unit.create(owner, this.crucibleUnitId, x, y, 270);
      crucible.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 20);
      this.pour(crucible, owner, crucible.x, crucible.y);
    };
    vehicle.unit.startAbilityCooldown(
      weaponDummyAbilityIds[weaponIndex],
      this.cooldown,
    );
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, tip);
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

  private pour(crucible: Unit, owner: MapPlayer, cx: number, cy: number) {
    // Rings 90 apart (a step: 3 s), a pool about every 130 around each; the
    // outer ring's flames reach about 400
    const pools: Pool[] = [
      { distance: 0, x: cx, y: cy, lava: undefined, fire: undefined },
    ];
    for (let r = 90; r <= 360; r += 90) {
      const n = Math.round((2 * Math.PI * r) / 130);
      const offset = RandomNumberGenerator.random(0, 359) * MULT;
      for (let i = 0; i < n; i++) {
        const radians = offset + (2 * Math.PI * i) / n;
        pools.push({
          distance: r,
          x: cx + r * Math.cos(radians),
          y: cy + r * Math.sin(radians),
          lava: undefined,
          fire: undefined,
        });
      }
    }
    const at = Point.create(cx, cy);
    let ticks = 0;

    const t = TimerUtils.newTimer();
    t.start(0.1, true, () => {
      ticks++;
      // The fire is the lava 3 s ago; the lava cools 3 s before the end
      const molten = ticks <= 170;
      const cooling = ticks === 170;
      const done = ticks >= 200;
      if (!done && !crucible.isAlive()) {
        // Destroyed: nothing spreads or burns any more
        TimerUtils.releaseTimer(t);
        at.destroy();
        for (const pool of pools) {
          pool.fire?.destroy();
          if (pool.lava == null) continue;
          pool.lava.setAlpha(0);
          pool.lava.scale = 0;
          pool.lava.destroy();
        }
        return;
      }
      const lavaRadius = molten ? Math.min(400, 3 * ticks) : 0;
      const fireRadius = Math.max(0, Math.min(400, 3 * (ticks - 30)));
      for (const pool of pools) {
        if (molten && pool.lava == null && pool.distance <= lavaRadius) {
          pool.lava = Effect.create(
            "Doodads/Dungeon/Props/LavaCracks/LavaCracks0.mdl",
            pool.x,
            pool.y,
          );
        }
        if (ticks > 30 && pool.fire == null && pool.distance <= fireRadius) {
          pool.fire = Effect.create(
            "Abilities/Spells/Orc/LiquidFire/Liquidfire.mdl",
            pool.x,
            pool.y,
          );
        }
      }

      if (ticks % 5 === 0) {
        const grp = Group.fromRange(Math.max(lavaRadius, fireRadius), at);
        grp.for((u) => {
          if (!u.isAlive()) return;
          if (!u.isEnemy(owner)) return;
          if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
          if (u.isUnitType(UNIT_TYPE_FLYING)) return;

          const dx = u.x - cx;
          const dy = u.y - cy;
          const inFire = dx * dx + dy * dy <= fireRadius * fireRadius;
          crucible.damageTarget(
            u.handle,
            (molten ? 30 : 0) + (inFire ? 20 : 0),
            false,
            false,
            ATTACK_TYPE_NORMAL,
            DAMAGE_TYPE_MAGIC,
            WEAPON_TYPE_WHOKNOWS,
          );
        });
        grp.destroy();
      }
      // The lava model has no death animation, so the game leaves a destroyed
      // one lying for seconds: fade it out over the last second and hide it
      if (ticks > 160 && molten) {
        for (const pool of pools) {
          if (pool.lava == null) continue;
          pool.lava.setAlpha(Math.floor(25.5 * (170 - ticks)));
          if (!cooling) continue;
          pool.lava.scale = 0;
          pool.lava.destroy();
          pool.lava = undefined;
        }
      }
      if (!done) return;

      TimerUtils.releaseTimer(t);
      at.destroy();
      for (const pool of pools) pool.fire?.destroy();
    });
  }
}
