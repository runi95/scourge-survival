import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Group } from "../../../Utility/Group";

// Blademaster + Chain Lightning: every 8 s, once an enemy unit is within 600
// of the hero (looked for every second), the Blademaster (o00F, acquiring
// nothing) strikes 10 times in a row, 0.6 s apart, like a chain lightning
// that is him. Each strike is Earthsplitter's leap at 1.5 times its speed: he
// appears 90 from his target facing it, unseen, playing Attack Slam (its
// sword landing at 0.5 s), fades in from 0.05 to 0.25 s, and when the sword
// lands the target takes 200 from the hero (Chain Lightning's bolt impact);
// he fades out by 0.65 s and is removed. A flying target he strikes at its
// own height (Crow Form's trick). The first target is a random visible enemy
// unit within 600 of the hero; each next one a random visible enemy within
// 500 of the last strike, the one just struck too if it lives (else within
// 600 of the hero; the chain ends with none). Chain Lightning's secondary
// bolt flashes for 0.2 s from the last strike to where he reappears
export class BladeDance extends WeaponUpgradeRecipe {
  public readonly cooldown = 8;
  public readonly itemTypeId = FourCC("I0G2");
  public readonly merchantItemTypeId = FourCC("I0G3");
  public readonly recipe: number[] = [FourCC("I0FA"), FourCC("I00Q")];

  private readonly timers = new Map<number, Timer>();
  private readonly blademasterUnitTypeId: number = FourCC("o00F");
  private readonly crowFormAbilityId: number = FourCC("Amrf");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    // Seconds until the next chain may start
    let wait = 0;
    const tick = () => {
      if (wait > 0) {
        wait -= 1;
        return;
      }

      const hero = vehicle.unit;
      const first = this.pick(this.enemies(hero.x, hero.y, 600, owner));
      if (first == null) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      wait = this.cooldown - 1;
      this.chain(vehicle, owner, first);
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(1, true, tick);
    tick();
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

  // 10 strikes 0.6 s apart, each at the next target
  private chain(vehicle: Vehicle, owner: MapPlayer, first: Unit): void {
    let strikes = 0;
    let target: Unit | undefined = first;
    let lastX: number | undefined;
    let lastY: number | undefined;

    const t = TimerUtils.newTimer();
    const next = () => {
      if (target == null) {
        TimerUtils.releaseTimer(t);
        return;
      }
      const prey = target;
      const at = this.strike(vehicle, owner, prey, lastX, lastY);
      lastX = at[0];
      lastY = at[1];
      strikes++;
      if (strikes >= 10) {
        TimerUtils.releaseTimer(t);
        return;
      }
      // (chosen now, struck in 0.6 s: the one struck may still be alive)
      t.start(0.6, false, () => {
        const hero = vehicle.unit;
        target =
          this.pick(this.enemies(lastX, lastY, 500, owner)) ??
          this.pick(this.enemies(hero.x, hero.y, 600, owner));
        next();
      });
    };
    next();
  }

  // One strike at prey, in twentieths of a second (see above); returns where
  // the sword lands
  private strike(
    vehicle: Vehicle,
    owner: MapPlayer,
    prey: Unit,
    fromX: number | undefined,
    fromY: number | undefined,
  ): [number, number] {
    const radians = RandomNumberGenerator.random(0, 359) * (Math.PI / 180);
    const { x, y } = prey;
    const bx = x + 90 * Math.cos(radians);
    const by = y + 90 * Math.sin(radians);
    const facing = (radians + Math.PI) * bj_RADTODEG;
    const height = prey.isUnitType(UNIT_TYPE_FLYING) ? prey.getflyHeight() : 0;

    const unit = Unit.create(owner, this.blademasterUnitTypeId, bx, by, facing);
    unit.acquireRange = 0;
    unit.setVertexColor(255, 255, 255, 0);
    // (exactly there: placing him would step him around the units in the way)
    unit.x = bx;
    unit.y = by;
    if (height > 0) {
      if (unit.addAbility(this.crowFormAbilityId)) {
        unit.removeAbility(this.crowFormAbilityId);
      }
      unit.setflyHeight(height, 0);
    }
    unit.setAnimation("attack slam");
    unit.queueAnimation("stand");
    unit.setTimeScale(1.5);

    // The bolt from the last strike to here
    if (fromX != null && fromY != null) {
      const ground = Point.create(fromX, fromY);
      const z1 = ground.z + 60;
      ground.setPosition(x, y);
      const z2 = ground.z + height + 60;
      ground.destroy();
      const bolt = AddLightningEx("CLSB", false, fromX, fromY, z1, x, y, z2);
      const fade = TimerUtils.newTimer();
      fade.start(0.2, false, () => {
        TimerUtils.releaseTimer(fade);
        DestroyLightning(bolt);
      });
    }

    let tick = 0;
    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      tick++;
      if (tick <= 5) {
        unit.setVertexColor(255, 255, 255, Math.floor((255 * tick) / 5));
      }
      if (tick === 10 && prey.isAlive()) {
        Effect.createAttachment(
          "Abilities/Weapons/Bolt/BoltImpact.mdl",
          prey,
          "origin",
        ).destroy();
        vehicle.unit.damageTarget(
          prey.handle,
          200,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      }
      if (tick > 10) {
        unit.setVertexColor(
          255,
          255,
          255,
          Math.max(0, Math.floor((255 * (13 - tick)) / 3)),
        );
      }
      if (tick >= 13) {
        TimerUtils.releaseTimer(t);
        unit.destroy();
      }
    });
    return [x, y];
  }

  private pick(units: Unit[]): Unit | undefined {
    if (units.length === 0) return undefined;
    return units[RandomNumberGenerator.random(0, units.length - 1)];
  }

  // The visible enemy units within range of (x, y), air and ground
  private enemies(x: number, y: number, range: number, owner: MapPlayer) {
    const enemies: Unit[] = [];
    const at = Point.create(x, y);
    const grp = Group.fromRange(range, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();
    at.destroy();
    return enemies;
  }
}
