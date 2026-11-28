import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

interface Puddle {
  x: number;
  y: number;
  // Seconds it keeps burning
  left: number;
  effect: Effect;
}

interface Grove {
  // Enemies dripping sap, by handle id: seconds left and since the last drop
  dripping: Map<number, { unit: Unit; left: number; drop: number }>;
  puddles: Puddle[];
  timers: Timer[];
}

// Every 4 seconds a sap-tipped spear (1000 a second) at a random enemy unit
// within 700, one not dripping if it can: 30, slowed by 25% for 6 s (A05Y).
// For 6 s it drips a puddle of burning sap every 0.75 s where it is, each
// burning 2.5 s: every 0.5 s 15 to every enemy ground unit within 120 of one
// (once, however many it stands in)
export class BurningSap extends WeaponUpgradeRecipe {
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I0D0");
  public readonly merchantItemTypeId = FourCC("I0D1");
  public readonly recipe: number[] = [FourCC("I005")];

  private readonly groves = new Map<number, Grove>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly slowAbilityId: number = FourCC("A05Y");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const grove: Grove = { dripping: new Map(), puddles: [], timers: [] };
    this.groves.set(itemId, grove);

    const hurl = () => {
      const hero = vehicle.unit;
      const dry: Unit[] = [];
      const all: Unit[] = [];
      const grp = Group.fromRange(700, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        all.push(u);
        if (!grove.dripping.has(u.id)) dry.push(u);
      });
      grp.destroy();
      const pool = dry.length > 0 ? dry : all;
      if (pool.length === 0) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const target = pool[RandomNumberGenerator.random(0, pool.length - 1)];
      this.spear(hero, owner, target, grove);
    };
    const throwing = TimerUtils.newTimer();
    throwing.start(this.cooldown, true, hurl);

    let ticks = 0;
    const burn = TimerUtils.newTimer();
    burn.start(0.25, true, () => {
      ticks++;
      const hero = vehicle.unit;
      for (const [id, drip] of grove.dripping) {
        drip.left -= 0.25;
        drip.drop -= 0.25;
        if (drip.left <= 0 || !drip.unit.isAlive()) {
          grove.dripping.delete(id);
          continue;
        }
        if (drip.drop > 0) continue;
        drip.drop = 0.75;
        const effect = Effect.create(
          "Abilities/Spells/Orc/LiquidFire/Liquidfire.mdl",
          drip.unit.x,
          drip.unit.y,
        );
        effect.scale = 0.7;
        grove.puddles.push({
          x: drip.unit.x,
          y: drip.unit.y,
          left: 2.5,
          effect,
        });
      }

      const burnt = new Set<Unit>();
      for (let i = grove.puddles.length - 1; i >= 0; i--) {
        const puddle = grove.puddles[i];
        if (ticks % 2 === 0) {
          const at = Point.create(puddle.x, puddle.y);
          const g = Group.fromRange(120, at);
          g.for((u) => {
            if (burnt.has(u)) return;
            if (!u.isAlive()) return;
            if (!u.isEnemy(owner)) return;
            if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
            if (u.isUnitType(UNIT_TYPE_FLYING)) return;

            burnt.add(u);
            hero.damageTarget(
              u.handle,
              15,
              false,
              false,
              ATTACK_TYPE_NORMAL,
              DAMAGE_TYPE_MAGIC,
              WEAPON_TYPE_WHOKNOWS,
            );
          });
          g.destroy();
          at.destroy();
        }
        puddle.left -= 0.25;
        if (puddle.left > 0) continue;
        puddle.effect.destroy();
        grove.puddles.splice(i, 1);
      }
    });
    grove.timers.push(throwing, burn);
    hurl();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const grove = this.groves.get(itemId);
    this.groves.delete(itemId);
    if (grove == null) return;
    for (const t of grove.timers) TimerUtils.releaseTimer(t);
    for (const puddle of grove.puddles) puddle.effect.destroy();
    grove.puddles.length = 0;
    grove.dripping.clear();
  }

  private spear(hero: Unit, owner: MapPlayer, target: Unit, grove: Grove) {
    const missile = Effect.create(
      "Abilities/Weapons/Dryadmissile/Dryadmissile.mdl",
      hero.x,
      hero.y,
    );
    missile.z = 80;
    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      // 1000 a second, following its target
      const dx = target.x - missile.x;
      const dy = target.y - missile.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 30) {
        missile.x += (30 * dx) / d;
        missile.y += (30 * dy) / d;
        missile.setYaw(Atan2(dy, dx));
        return;
      }
      TimerUtils.releaseTimer(t);
      missile.destroy();
      if (!target.isAlive()) return;
      hero.damageTarget(
        target.handle,
        30,
        false,
        false,
        ATTACK_TYPE_PIERCE,
        DAMAGE_TYPE_NORMAL,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (!target.isAlive()) return;
      grove.dripping.set(target.id, { unit: target, left: 6, drop: 0 });
      const dummy = Unit.create(owner, this.dummyUnitId, target.x, target.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.addAbility(this.slowAbilityId);
      dummy.issueTargetOrder("slow", target);
    });
  }
}
