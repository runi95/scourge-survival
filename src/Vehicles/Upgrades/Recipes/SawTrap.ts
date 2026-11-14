import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Saw {
  blade: Effect;
  at: Point;
  // Where it rolls to, while it is on its way
  toX: number;
  toY: number;
  // How many 0.25 s cuts in a row each enemy in it has taken, by handle id
  inside: Map<number, number>;
  timers: Timer[];
}

// A glaive turned on its edge as a big saw blade, turning slowly on the spot.
// It is set down under the hero, and every 30 s it rolls back to the hero at
// 1000 a second. Every 0.25 s it cuts every enemy ground unit within 200 of
// it: 2 for every cut in a row that enemy has taken in it, up to 24 (96 a
// second) from the 12th on. An enemy that steps out starts over
export class SawTrap extends WeaponUpgradeRecipe {
  public readonly cooldown = 30;
  public readonly itemTypeId = FourCC("I0D2");
  public readonly merchantItemTypeId = FourCC("I0D3");
  public readonly recipe: number[] = [FourCC("I00O"), FourCC("I05R")];

  private readonly saws = new Map<number, Saw>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const hero = vehicle.unit;
    const blade = Effect.create(
      "Abilities/Weapons/GlaiveMissile/GlaiveMissile.mdl",
      hero.x,
      hero.y,
    );
    blade.scale = 3.5;
    blade.setHeight(90);
    const saw: Saw = {
      blade,
      at: Point.create(hero.x, hero.y),
      toX: hero.x,
      toY: hero.y,
      inside: new Map(),
      timers: [],
    };
    this.saws.set(itemId, saw);
    hero.startAbilityCooldown(
      weaponDummyAbilityIds[weaponIndex],
      this.cooldown,
    );

    const moves = TimerUtils.newTimer();
    moves.start(this.cooldown, true, () => {
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      saw.toX = hero.x;
      saw.toY = hero.y;
    });

    let yaw = 0;
    const rolls = TimerUtils.newTimer();
    rolls.start(0.03125, true, () => {
      // Half a turn a second on the spot, standing on its edge
      yaw += Math.PI / 32;
      saw.blade.setOrientation(yaw, 0, Math.PI / 2);

      const dx = saw.toX - saw.at.x;
      const dy = saw.toY - saw.at.y;
      const left = Math.sqrt(dx * dx + dy * dy);
      if (left < 1) return;
      const step = Math.min(1, 31.25 / left);
      saw.at.setPosition(saw.at.x + dx * step, saw.at.y + dy * step);
      saw.blade.x = saw.at.x;
      saw.blade.y = saw.at.y;
    });

    const cuts = TimerUtils.newTimer();
    cuts.start(0.25, true, () => this.cut(hero, owner, saw));
    saw.timers.push(moves, rolls, cuts);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const saw = this.saws.get(itemId);
    this.saws.delete(itemId);
    if (saw == null) return;
    for (const t of saw.timers) TimerUtils.releaseTimer(t);
    saw.blade.destroy();
    saw.at.destroy();
  }

  private cut(hero: Unit, owner: MapPlayer, saw: Saw): void {
    const inside = new Map<number, number>();
    const grp = Group.fromRange(200, saw.at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      const cuts = Math.min(12, (saw.inside.get(u.id) ?? 0) + 1);
      inside.set(u.id, cuts);
      if (cuts === 1 || cuts === 12) {
        Effect.createAttachment(
          "Objects/Spawnmodels/Critters/Little_Blood/LittleBloodExplosion.mdl",
          u,
          "chest",
        ).destroy();
      }
      hero.damageTarget(
        u.handle,
        2 * cuts,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_NORMAL,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
    grp.destroy();
    saw.inside = inside;
  }
}
