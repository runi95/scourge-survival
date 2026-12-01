import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";
import { GameMap } from "../../../Game/GameMap";

const MULT = Math.PI / 180;

interface Wave {
  timer: Timer;
  segments: Effect[];
  at: Point;
}

interface Tide {
  timer: Timer;
  // The wave still rolling, if any (7 s of every 12)
  wave: Wave | undefined;
  elementals: Unit[];
}

export class TidalWave extends WeaponUpgradeRecipe {
  public readonly cooldown = 12;
  public readonly itemTypeId = FourCC("I01U");
  public readonly merchantItemTypeId = FourCC("I01V");
  public readonly recipe: number[] = [FourCC("I00M"), FourCC("I00M")];

  private readonly tides = new Map<number, Tide>();
  private readonly elementalUnitId: number = FourCC("h00R");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const tide: Tide = {
      timer: TimerUtils.newTimer(),
      wave: undefined,
      elementals: [],
    };
    this.tides.set(itemId, tide);

    const roll = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.roll(hero, owner, tide);
    };
    tide.timer.start(this.cooldown, true, roll);
    roll();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const tide = this.tides.get(itemId);
    this.tides.delete(itemId);
    if (tide == null) return;
    TimerUtils.releaseTimer(tide.timer);
    if (tide.wave != null) this.ebb(tide);
    for (const elemental of tide.elementals) {
      if (elemental.isAlive()) elemental.kill();
    }
    tide.elementals.length = 0;
  }

  // From 900 behind the hero, through it and on towards the largest group of
  // enemy units within 1200 (the way the hero faces when there are none):
  // 2100 at 300 a second, 1600 wide
  private roll(hero: Unit, owner: MapPlayer, tide: Tide) {
    if (tide.wave != null) this.ebb(tide);

    const target = this.largestGroup(hero, owner);
    const angle =
      target == null
        ? hero.facing * MULT
        : Atan2(target.y - hero.y, target.x - hero.x);
    const dx = Math.cos(angle);
    const dy = Math.sin(angle);
    const sx = hero.x - 900 * dx;
    const sy = hero.y - 900 * dy;

    // 7 smaller waves side by side, every other one a little behind
    const segments: Effect[] = [];
    for (let i = 0; i < 7; i++) {
      const lateral = -675 + 225 * i;
      const back = i % 2 === 1 ? 40 : 0;
      const segment = Effect.create(
        "Abilities/Spells/Other/CrushingWave/CrushingWaveMissile.mdl",
        sx - back * dx - lateral * dy,
        sy - back * dy + lateral * dx,
      );
      segment.scale = 0.45;
      segment.setYaw(angle);
      segments.push(segment);
    }
    const wave: Wave = {
      timer: TimerUtils.newTimer(),
      segments,
      at: Point.create(sx, sy),
    };
    tide.wave = wave;

    const hit = new Set<unit>();
    let ticks = 0;
    wave.timer.start(0.05, true, () => {
      ticks++;
      const d = 15 * ticks;
      const fx = sx + d * dx;
      const fy = sy + d * dy;

      segments.forEach((segment, i) => {
        const lateral = -675 + 225 * i;
        const back = i % 2 === 1 ? 40 : 0;
        const x = fx - back * dx - lateral * dy;
        const y = fy - back * dy + lateral * dx;
        wave.at.setPosition(x, y);
        segment.setPosition(x, y, wave.at.z);
      });

      // Every enemy unit the front passes over, once
      wave.at.setPosition(fx, fy);
      const grp = Group.fromRange(850, wave.at);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (hit.has(u.handle)) return;
        const along = (u.x - sx) * dx + (u.y - sy) * dy;
        const lateral = (u.y - sy) * dx - (u.x - sx) * dy;
        if (along > d + 60 || along < d - 150) return;
        if (lateral > 800 || lateral < -800) return;

        hit.add(u.handle);
        Effect.createAttachment(
          "Abilities/Spells/Other/CrushingWave/CrushingWaveDamage.mdl",
          u,
          "origin",
        ).destroy();
        hero.damageTarget(
          u.handle,
          120,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();

      // A Tidal Elemental every second, in the water behind the front
      if (ticks % 20 === 0) this.rise(owner, tide, sx, sy, dx, dy, d, angle);

      if (ticks >= 140) this.ebb(tide);
    });
  }

  private rise(
    owner: MapPlayer,
    tide: Tide,
    sx: number,
    sy: number,
    dx: number,
    dy: number,
    d: number,
    angle: number,
  ) {
    const along = d - RandomNumberGenerator.random(100, 500);
    const lateral = RandomNumberGenerator.random(-500, 500);
    let x = sx + along * dx - lateral * dy;
    let y = sy + along * dy + lateral * dx;
    const area = GameMap.PLAYER_AREAS[owner.id];
    if (area != null) {
      x = Math.max(area.minX + 64, Math.min(area.maxX - 64, x));
      y = Math.max(area.minY + 64, Math.min(area.maxY - 64, y));
    }

    const elemental = Unit.create(
      owner,
      this.elementalUnitId,
      x,
      y,
      angle / MULT,
    );
    elemental.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 8);
    elemental.setAnimation("birth");
    elemental.queueAnimation("stand");
    for (let i = tide.elementals.length - 1; i >= 0; i--) {
      if (!tide.elementals[i].isAlive()) tide.elementals.splice(i, 1);
    }
    tide.elementals.push(elemental);
  }

  private ebb(tide: Tide) {
    const { wave } = tide;
    tide.wave = undefined;
    if (wave == null) return;
    TimerUtils.releaseTimer(wave.timer);
    for (const segment of wave.segments) segment.destroy();
    wave.at.destroy();
  }

  // The enemy unit within 1200 of the hero with the most others within 300
  private largestGroup(hero: Unit, owner: MapPlayer): Unit | undefined {
    const enemies: Unit[] = [];
    const grp = Group.fromRange(1200, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();

    let target: Unit | undefined;
    let most = 0;
    for (const u of enemies) {
      let around = 0;
      for (const v of enemies) {
        const ox = v.x - u.x;
        const oy = v.y - u.y;
        if (ox * ox + oy * oy <= 300 * 300) around++;
      }
      if (around > most) {
        target = u;
        most = around;
      }
    }
    return target;
  }
}
