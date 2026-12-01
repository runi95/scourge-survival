import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Captive {
  unit: Unit;
  angle: number;
  // How far it rides from the wall's middle
  offset: number;
}

// A unit caught by one storm or more: the first of them carries it
interface Held {
  captives: Captive[];
  effect: Effect;
  height: number;
}

interface Storm {
  timer: Timer;
  winds: Effect[];
  rain: Effect;
  at: Point;
  captives: Captive[];
}

interface Eye {
  timer: Timer;
  storm: Storm | undefined;
}

export class EyeOfTheStorm extends WeaponUpgradeRecipe {
  public readonly cooldown = 18;
  public readonly itemTypeId = FourCC("I04G");
  public readonly merchantItemTypeId = FourCC("I04H");
  public readonly recipe: number[] = [FourCC("I0FC"), FourCC("I00X")];

  private readonly eyes = new Map<number, Eye>();
  private readonly held = new Map<unit, Held>();
  private readonly crowFormAbilityId: number = FourCC("Amrf");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const eye: Eye = { timer: TimerUtils.newTimer(), storm: undefined };
    this.eyes.set(itemId, eye);

    const rise = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.rise(hero, owner, eye);
    };
    eye.timer.start(this.cooldown, true, rise);
    rise();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const eye = this.eyes.get(itemId);
    this.eyes.delete(itemId);
    if (eye == null) return;
    TimerUtils.releaseTimer(eye.timer);
    this.calm(eye);
  }

  // 10 s: the winds sweep out to 500 in the first half second and turn round
  // the hero once every 3 s
  private rise(hero: Unit, owner: MapPlayer, eye: Eye) {
    this.calm(eye);

    const winds: Effect[] = [];
    for (let i = 0; i < 10; i++) {
      const wind = Effect.create(
        "Abilities/Spells/Other/Tornado/TornadoElementalSmall.mdl",
        hero.x,
        hero.y,
      );
      wind.scale = 1;
      winds.push(wind);
    }
    const rain = Effect.create(
      "Abilities/Spells/NightElf/Tranquility/Tranquility.mdl",
      hero.x,
      hero.y,
    );
    rain.scale = 0.55;
    const storm: Storm = {
      timer: TimerUtils.newTimer(),
      winds,
      rain,
      at: Point.create(hero.x, hero.y),
      captives: [],
    };
    eye.storm = storm;

    let ticks = 0;
    let spin = RandomNumberGenerator.random(0, 359) * MULT;
    storm.timer.start(0.05, true, () => {
      ticks++;
      const { x, y } = hero;
      const wall = Math.min(500, 50 * ticks);
      spin += 6 * MULT;

      winds.forEach((wind, i) => {
        const angle = spin + i * 36 * MULT;
        const wx = x + wall * Math.cos(angle);
        const wy = y + wall * Math.sin(angle);
        storm.at.setPosition(wx, wy);
        wind.setPosition(wx, wy, storm.at.z);
      });
      storm.at.setPosition(x, y);
      rain.setPosition(x, y, storm.at.z);

      // Everything the winds reach, up to 12 at a time
      for (let i = storm.captives.length - 1; i >= 0; i--) {
        if (!storm.captives[i].unit.isAlive()) this.drop(storm, i);
      }
      if (storm.captives.length < 12) {
        const grp = Group.fromRange(wall + 40, storm.at);
        grp.for((u) => {
          if (storm.captives.length >= 12) return;
          if (!u.isAlive()) return;
          if (!u.isEnemy(owner)) return;
          if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
          if (storm.captives.some((c) => c.unit.handle === u.handle)) return;
          this.catch(storm, u, x, y);
        });
        grp.destroy();
      }

      // Round the hero with the winds
      for (const captive of storm.captives) {
        captive.angle += 6 * MULT;
        if (this.held.get(captive.unit.handle)?.captives[0] !== captive)
          continue;
        const r = Math.max(0, wall + captive.offset);
        captive.unit.x = x + r * Math.cos(captive.angle);
        captive.unit.y = y + r * Math.sin(captive.angle);
        BlzSetUnitFacingEx(captive.unit.handle, captive.angle / MULT + 90);
      }

      // Every second the caught are hurt, and the eye heals 12 for each
      if (ticks % 20 === 0) {
        for (const captive of storm.captives) {
          hero.damageTarget(
            captive.unit.handle,
            80,
            false,
            false,
            ATTACK_TYPE_NORMAL,
            DAMAGE_TYPE_MAGIC,
            WEAPON_TYPE_WHOKNOWS,
          );
        }
        this.heal(owner, storm, 12 * storm.captives.length);
      }

      if (ticks >= 200) this.calm(eye);
    });
  }

  private catch(storm: Storm, u: Unit, x: number, y: number) {
    const captive: Captive = {
      unit: u,
      angle: Atan2(u.y - y, u.x - x),
      offset: RandomNumberGenerator.random(-40, 40),
    };
    storm.captives.push(captive);

    const held = this.held.get(u.handle);
    if (held != null) {
      held.captives.push(captive);
      return;
    }
    BlzPauseUnitEx(u.handle, true);
    const height = u.getflyHeight();
    if (u.addAbility(this.crowFormAbilityId)) {
      u.removeAbility(this.crowFormAbilityId);
    }
    u.setflyHeight(height + 90, 0);
    this.held.set(u.handle, {
      captives: [captive],
      effect: Effect.createAttachment(
        "Abilities/Spells/NightElf/Cyclone/CycloneTarget.mdl",
        u,
        "origin",
      ),
      height,
    });
  }

  // Lets go of a storm's i-th captive; another storm still holding it
  // carries it on
  private drop(storm: Storm, i: number) {
    const captive = storm.captives[i];
    storm.captives.splice(i, 1);
    const u = captive.unit;
    const held = this.held.get(u.handle);
    if (held == null) return;
    const k = held.captives.indexOf(captive);
    if (k >= 0) held.captives.splice(k, 1);
    if (held.captives.length > 0) return;

    this.held.delete(u.handle);
    held.effect.destroy();
    if (!u.isAlive()) return;
    u.setflyHeight(held.height, 0);
    BlzPauseUnitEx(u.handle, false);
    if (u.isUnitType(UNIT_TYPE_FLYING)) return;
    // Not left on a cliff: back towards the hero until it can walk
    const hero = storm.at;
    for (let step = 0; step < 10; step++) {
      // (true where it is not walkable)
      if (!IsTerrainPathable(u.x, u.y, PATHING_TYPE_WALKABILITY)) return;
      u.x += 0.1 * (hero.x - u.x);
      u.y += 0.1 * (hero.y - u.y);
    }
  }

  private heal(owner: MapPlayer, storm: Storm, amount: number) {
    if (amount <= 0) return;
    const grp = Group.fromRange(450, storm.at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (u.owner.id !== owner.id) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.life >= u.maxLife) return;

      u.life += amount;
      Effect.createAttachment(
        "Abilities/Spells/NightElf/Tranquility/TranquilityTarget.mdl",
        u,
        "origin",
      ).destroy();
    });
    grp.destroy();
  }

  private calm(eye: Eye) {
    const { storm } = eye;
    eye.storm = undefined;
    if (storm == null) return;
    TimerUtils.releaseTimer(storm.timer);
    for (const wind of storm.winds) wind.destroy();
    storm.rain.destroy();
    for (let i = storm.captives.length - 1; i >= 0; i--) this.drop(storm, i);
    storm.at.destroy();
  }
}
