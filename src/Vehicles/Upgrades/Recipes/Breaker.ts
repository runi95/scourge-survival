import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { StunUtils } from "../../../Utility/StunUtils";

const MULT = Math.PI / 180;

interface Tide {
  elemental: Unit | undefined;
  // Seconds until a fallen elemental rises again
  back: number;
  // Seconds until the next surge
  surge: number;
  // Breaking: hidden and on its way as a wave
  breaking: boolean;
  timer: Timer;
}

// A Water Elemental (h002: 27 - 43 every 0.5 s, 450 life, static) by the hero
// for as long as the item is held, risen again 10 s after it falls. Every 5
// seconds the hero throws a storm hammer (1500 a second) at the enemy unit
// within 800 of it farthest from the elemental, and the elemental breaks into
// a wave and surges after it (900 a second): every enemy ground unit within
// 120 of the wave is swept along with it. Where the hammer lands its target
// takes 150 and is stunned for 1.5 s; the wave crashes there, every enemy it
// swept along takes 100 and is stunned for 1 s, and the elemental rises there
export class Breaker extends WeaponUpgradeRecipe {
  public readonly cooldown = 5;
  public readonly itemTypeId = FourCC("I06G");
  public readonly merchantItemTypeId = FourCC("I06H");
  public readonly recipe: number[] = [FourCC("I00M")];

  private readonly tides = new Map<number, Tide>();
  private readonly elementalUnitId: number = FourCC("h002");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    // (the first surge as soon as there is a target)
    const tide: Tide = {
      elemental: undefined,
      back: 0,
      surge: 0,
      breaking: false,
      timer: TimerUtils.newTimer(),
    };
    this.tides.set(itemId, tide);
    this.rise(owner, tide, vehicle.unit.x + 150, vehicle.unit.y);

    tide.timer.start(0.25, true, () => {
      const hero = vehicle.unit;
      // (counted down while it surges and while it is down too: a surge every
      // cooldown)
      tide.surge -= 0.25;
      if (tide.breaking) return;
      const { elemental } = tide;
      if (elemental == null || !elemental.isAlive()) {
        if (elemental != null) {
          tide.elemental = undefined;
          tide.back = 10;
          hero.startAbilityCooldown(weaponDummyAbilityIds[weaponIndex], 10);
          // (counted down from the next tick: it rises as the icon's cooldown
          // ends)
          return;
        }
        tide.back -= 0.25;
        if (tide.back <= 0) this.rise(owner, tide, hero.x + 150, hero.y);
        return;
      }

      if (tide.surge > 0) return;
      const target = this.farthest(hero, owner, elemental);
      if (target == null) return;
      tide.surge = this.cooldown;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.throwHammer(hero, target);
      this.surge(hero, owner, tide, elemental, target);
    });
  }

  public onDrop(
    vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const tide = this.tides.get(itemId);
    this.tides.delete(itemId);
    if (tide == null) return;
    TimerUtils.releaseTimer(tide.timer);
    const { elemental } = tide;
    if (elemental == null) return;
    if (elemental.isAlive()) {
      elemental.show = true;
      elemental.kill();
    } else {
      // Fallen since the last tick: its wait to rise again on the icon, as
      // the tick would have put it, to be kept through the drop
      vehicle.unit.startAbilityCooldown(weaponDummyAbilityIds[weaponIndex], 10);
    }
  }

  private rise(owner: MapPlayer, tide: Tide, x: number, y: number) {
    const elemental = Unit.create(owner, this.elementalUnitId, x, y);
    elemental.setAnimation("birth");
    elemental.queueAnimation("stand");
    tide.elemental = elemental;
  }

  private farthest(
    hero: Unit,
    owner: MapPlayer,
    elemental: Unit,
  ): Unit | undefined {
    let target: Unit | undefined;
    let farthest = -1;
    const grp = Group.fromRange(800, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (!u.isVisible(owner)) return;

      const d = (u.x - elemental.x) ** 2 + (u.y - elemental.y) ** 2;
      if (d <= farthest) return;
      farthest = d;
      target = u;
    });
    grp.destroy();
    return target;
  }

  private throwHammer(hero: Unit, target: Unit) {
    const hammer = Effect.create(
      "Abilities/Spells/Human/StormBolt/StormBoltMissile.mdl",
      hero.x,
      hero.y,
    );
    hammer.z = 80;
    let x = hero.x;
    let y = hero.y;

    const t = TimerUtils.newTimer();
    t.start(0.03125, true, () => {
      const dx = target.x - x;
      const dy = target.y - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 47 && target.isAlive()) {
        x += (47 * dx) / d;
        y += (47 * dy) / d;
        hammer.x = x;
        hammer.y = y;
        hammer.setYaw(Atan2(dy, dx));
        return;
      }
      TimerUtils.releaseTimer(t);
      hammer.destroy();
      if (!target.isAlive()) return;

      Effect.create(
        "Abilities/Spells/Human/StormBolt/StormBoltTarget.mdl",
        target.x,
        target.y,
      ).destroy();
      hero.damageTarget(
        target.handle,
        150,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (target.isAlive()) StunUtils.stunUnit(target.handle, 1.5);
    });
  }

  // The elemental hides and a wave runs from it to where the target is,
  // carrying every enemy ground unit it reaches; then it rises there
  private surge(
    hero: Unit,
    owner: MapPlayer,
    tide: Tide,
    elemental: Unit,
    target: Unit,
  ) {
    tide.breaking = true;
    elemental.show = false;
    let x = elemental.x;
    let y = elemental.y;
    const wave = Effect.create(
      "Abilities/Spells/Other/CrushingWave/CrushingWaveMissile.mdl",
      x,
      y,
    );
    const at = Point.create(x, y);
    const swept: Unit[] = [];
    // Where the target was last seen alive
    let tx = target.x;
    let ty = target.y;

    const t = TimerUtils.newTimer();
    t.start(0.03125, true, () => {
      if (target.isAlive()) {
        tx = target.x;
        ty = target.y;
      }
      const dx = tx - x;
      const dy = ty - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const done = d <= 28 || !elemental.isAlive();
      if (!done) {
        x += (28 * dx) / d;
        y += (28 * dy) / d;
      }
      wave.x = x;
      wave.y = y;
      wave.setYaw(Atan2(dy, dx));
      at.setPosition(x, y);

      const grp = Group.fromRange(120, at);
      grp.for((u) => {
        if (u === target) return;
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (u.isUnitType(UNIT_TYPE_FLYING)) return;
        if (swept.indexOf(u) < 0) swept.push(u);
      });
      grp.destroy();
      // The swept along ride the front of the wave
      swept.forEach((u, i) => {
        if (!u.isAlive()) return;
        const angle = ((i * 360) / Math.max(1, swept.length)) * MULT;
        const ux = x + 40 * Math.cos(angle);
        const uy = y + 40 * Math.sin(angle);
        if (IsTerrainPathable(ux, uy, PATHING_TYPE_WALKABILITY)) return;
        u.x = ux;
        u.y = uy;
      });
      if (!done) return;

      TimerUtils.releaseTimer(t);
      wave.destroy();
      at.destroy();
      tide.breaking = false;
      Effect.create(
        "Abilities/Spells/Other/CrushingWave/CrushingWaveDamage.mdl",
        x,
        y,
      ).destroy();
      for (const u of swept) {
        if (!u.isAlive()) continue;
        hero.damageTarget(
          u.handle,
          100,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
        if (u.isAlive()) StunUtils.stunUnit(u.handle, 1);
      }
      if (!elemental.isAlive()) return;
      elemental.setPosition(x, y);
      elemental.show = true;
      elemental.setAnimation("birth");
      elemental.queueAnimation("stand");
    });
  }
}
