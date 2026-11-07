import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { StunUtils } from "../../../Utility/StunUtils";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";

const MULT = Math.PI / 180;

interface Pool {
  // Distance from the crucible: the iron reaches it at that radius
  distance: number;
  x: number;
  y: number;
  lava: Effect | undefined;
  fire: Effect | undefined;
}

// Every 10 seconds a crucible (n00Q, 10 s) on walkable ground 150 from the
// hero. Molten iron spreads around it, 50 further every second up to 400
// (8 s), and stays molten 2 s more. Every 0.5 s every enemy ground unit in it
// takes 45; when it cools every enemy ground unit still in it is stunned
// (cast in iron) for 2 s
export class Crucible extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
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
      crucible.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 10);
      this.pour(hero, owner, x, y);
    };
    tip();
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

  private pour(hero: Unit, owner: MapPlayer, cx: number, cy: number) {
    // Rings 90 apart, a pool about every 130 around each; the outer ring's
    // flames reach about 400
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
      const radius = Math.min(400, 5 * ticks);
      for (const pool of pools) {
        if (pool.lava != null || pool.distance > radius) continue;
        pool.lava = Effect.create(
          "Doodads/Dungeon/Props/LavaCracks/LavaCracks0.mdl",
          pool.x,
          pool.y,
        );
        pool.fire = Effect.create(
          "Abilities/Spells/Orc/LiquidFire/Liquidfire.mdl",
          pool.x,
          pool.y,
        );
      }

      const cooled = ticks >= 100;
      if (ticks % 5 !== 0 && !cooled) return;
      const grp = Group.fromRange(radius, at);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (u.isUnitType(UNIT_TYPE_FLYING)) return;

        if (ticks % 5 === 0) {
          hero.damageTarget(
            u.handle,
            45,
            false,
            false,
            ATTACK_TYPE_NORMAL,
            DAMAGE_TYPE_MAGIC,
            WEAPON_TYPE_WHOKNOWS,
          );
        }
        if (cooled && u.isAlive()) {
          StunUtils.stunUnit(u.handle, 2);
          Effect.create(
            "Abilities/Spells/Human/ThunderClap/ThunderClapCaster.mdl",
            u.x,
            u.y,
          ).destroy();
        }
      });
      grp.destroy();
      if (!cooled) return;

      TimerUtils.releaseTimer(t);
      at.destroy();
      for (const pool of pools) {
        pool.lava?.destroy();
        pool.fire?.destroy();
      }
    });
  }
}
