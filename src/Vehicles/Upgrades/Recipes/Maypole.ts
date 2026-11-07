import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

// Every 5 seconds a rocket on a vine, anchored at the enemy unit within 800
// of the hero with the most enemies within 250 of it. It whirls around the
// anchor 3 times in 3 s, the vine winding in from 350 to 50, and every enemy
// unit within 90 of it takes 40 (at most once a turn). Then every enemy
// ground unit within 250 of the anchor takes 100 and is rooted (A046,
// Entangling Roots: 2.5 s, 50 a second)
export class Maypole extends WeaponUpgradeRecipe {
  public readonly cooldown = 5;
  public readonly itemTypeId = FourCC("I0DO");
  public readonly merchantItemTypeId = FourCC("I0DP");
  public readonly recipe: number[] = [FourCC("I00N"), FourCC("I05P")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly rootsAbilityId: number = FourCC("A046");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      const enemies: Unit[] = [];
      const grp = Group.fromRange(800, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        enemies.push(u);
      });
      grp.destroy();
      if (enemies.length === 0) return;

      let anchor = enemies[0];
      let most = 0;
      for (const u of enemies) {
        let around = 0;
        for (const v of enemies) {
          if ((v.x - u.x) ** 2 + (v.y - u.y) ** 2 <= 250 * 250) around++;
        }
        if (around > most) {
          anchor = u;
          most = around;
        }
      }

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.whirl(hero, owner, anchor.x, anchor.y);
    });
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

  private whirl(hero: Unit, owner: MapPlayer, ax: number, ay: number) {
    // From the side facing the hero, around 3 times in 100 steps
    const start = Atan2(hero.y - ay, hero.x - ax) / MULT;
    const pole = Effect.create(
      "Abilities/Spells/NightElf/EntanglingRoots/EntanglingRootsTarget.mdl",
      ax,
      ay,
    );
    const rocket = Effect.create(
      "Abilities/Weapons/RocketMissile/RocketMissile.mdl",
      ax,
      ay,
    );
    rocket.z = 60;
    const vine = AddLightningEx("LEAS", false, ax, ay, 20, ax, ay, 60);
    const at = Point.create(ax, ay);
    let hit = new Set<Unit>();
    let step = 0;

    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      step++;
      const f = step / 100;
      const degrees = start + 1080 * f;
      const radius = 350 - 300 * f;
      const x = ax + radius * Math.cos(degrees * MULT);
      const y = ay + radius * Math.sin(degrees * MULT);
      rocket.x = x;
      rocket.y = y;
      rocket.setYaw((degrees + 90) * MULT);
      MoveLightningEx(vine, false, ax, ay, 20, x, y, 60);
      // A new turn: everyone can be struck again
      if (step % 33 === 0) hit = new Set<Unit>();

      at.setPosition(x, y);
      const grp = Group.fromRange(90, at);
      grp.for((u) => {
        if (hit.has(u)) return;
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        hit.add(u);
        hero.damageTarget(
          u.handle,
          40,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();
      if (step < 100) return;

      TimerUtils.releaseTimer(t);
      DestroyLightning(vine);
      rocket.destroy();
      pole.destroy();
      this.tangle(hero, owner, at);
      at.destroy();
    });
  }

  // The wound-up vine tangles everyone around the anchor
  private tangle(hero: Unit, owner: MapPlayer, at: Point) {
    const grp = Group.fromRange(250, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      hero.damageTarget(
        u.handle,
        100,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
      // A dummy can't root what the player can't see
      if (!u.isAlive() || !u.isVisible(owner)) return;
      const dummy = Unit.create(owner, this.dummyUnitId, u.x, u.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.addAbility(this.rootsAbilityId);
      dummy.issueTargetOrder("entanglingroots", u);
    });
    grp.destroy();
  }
}
