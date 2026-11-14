import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Saw {
  blade: Effect | undefined;
  at: Point;
  // Which way the blade lies, in radians
  yaw: number;
  // How many 0.25 s cuts in a row each enemy in it has taken, by handle id
  inside: Map<number, number>;
  timers: Timer[];
}

// A glaive stood on its edge as a big saw blade, sunk into the ground. Its
// model (SawBlade.mdx, tools/assets/saw_blade) is the game's glaive missile
// 3.5 times as big (248 in radius), on its edge along its yaw and spinning
// towards it, without the missile's wobble. It is set down under the hero,
// its middle at the ground, lying the way the hero faces. Every 30 s it is
// destroyed and a new one is spawned under the hero: the model's Birth rises
// out of the ground while spinning up, and its Death sinks back in while
// spinning down, 1 s each.
// Every 0.25 s it cuts every enemy ground unit touching it (within 40 of that
// line, plus the unit's collision size): 2 for every cut in a row that enemy
// has taken from it, up to 24 (96 a second) from the 12th on. An enemy that
// steps away starts over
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
    const saw: Saw = {
      blade: undefined,
      at: Point.create(hero.x, hero.y),
      yaw: 0,
      inside: new Map(),
      timers: [],
    };
    this.place(saw, hero);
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
      this.place(saw, hero);
    });

    const cuts = TimerUtils.newTimer();
    cuts.start(0.25, true, () => this.cut(hero, owner, saw));
    saw.timers.push(moves, cuts);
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
    saw.blade?.destroy();
    saw.at.destroy();
  }

  // Destroys the blade and spawns a new one under the hero, lying the way it
  // faces
  private place(saw: Saw, hero: Unit): void {
    saw.blade?.destroy();
    saw.at.setPosition(hero.x, hero.y);
    saw.yaw = hero.facing * MULT;
    saw.blade = Effect.create("war3mapImported/SawBlade.mdx", hero.x, hero.y);
    saw.blade.setOrientation(saw.yaw, 0, 0);
  }

  private cut(hero: Unit, owner: MapPlayer, saw: Saw): void {
    const inside = new Map<number, number>();
    const cos = Math.cos(saw.yaw);
    const sin = Math.sin(saw.yaw);
    const grp = Group.fromRange(330, saw.at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;
      // Its distance from the blade: past either end (240 out) and across it
      const rx = u.x - saw.at.x;
      const ry = u.y - saw.at.y;
      const past = Math.max(0, Math.abs(rx * cos + ry * sin) - 240);
      const across = ry * cos - rx * sin;
      const reach = 40 + u.collisionSize;
      if (past * past + across * across > reach * reach) return;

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
