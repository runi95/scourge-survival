import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";
import { Globals } from "../../../Utility/Globals";
import {
  RootboundDamageEvent,
  RootboundWeb,
} from "../../../Utility/DamageEngine/DamageEvents/RootboundDamageEvent";

interface Roots {
  web: RootboundWeb;
  // How long each enemy is still held, and the root joining it to the next
  held: Map<Unit, number>;
  joins: lightning[];
  timers: Timer[];
}

// Every 2 seconds a dagger from the shadows (75) and roots (A062, Entangling
// Roots: 6 s; their 30 a second is dealt here) for a random enemy ground unit
// within 600 that isn't held yet. The held enemies (3 at a time) are joined by one root under
// the ground: 30% of the damage one of them takes, from anything, goes to
// each of the others (RootboundDamageEvent)
export class Rootbound extends WeaponUpgradeRecipe {
  public readonly cooldown = 2;
  public readonly itemTypeId = FourCC("I0E8");
  public readonly merchantItemTypeId = FourCC("I0E9");
  public readonly recipe: number[] = [FourCC("I05Q"), FourCC("I05P")];

  private readonly roots = new Map<number, Roots>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly rootsAbilityId: number = FourCC("A062");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const roots: Roots = {
      web: { hero: vehicle.unit, bound: new Set<Unit>() },
      held: new Map<Unit, number>(),
      joins: [],
      timers: [],
    };
    this.roots.set(itemId, roots);

    const seize = TimerUtils.newTimer();
    seize.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      roots.web.hero = hero;
      const enemies: Unit[] = [];
      const grp = Group.fromRange(600, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (u.isUnitType(UNIT_TYPE_FLYING)) return;
        if (RootboundDamageEvent.WEBS.has(u.id)) return;

        enemies.push(u);
      });
      grp.destroy();
      if (enemies.length == 0) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const target =
        enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
      const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.addAbility(this.rootsAbilityId);
      dummy.issueTargetOrder("entanglingroots", target);
      roots.held.set(target, 6);
      roots.web.bound.add(target);
      RootboundDamageEvent.WEBS.set(target.id, roots.web);

      Effect.createAttachment(
        "Abilities/Spells/NightElf/shadowstrike/shadowstrike.mdl",
        target,
        "overhead",
      ).destroy();
      hero.damageTarget(
        target.handle,
        75,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    });

    const tend = TimerUtils.newTimer();
    tend.start(0.1, true, () => {
      if (roots.held.size == 0 && roots.joins.length == 0) return;
      for (const [u, seconds] of roots.held) {
        if (seconds > 0.1 && u.isAlive()) {
          roots.held.set(u, seconds - 0.1);
          // Every second it has been held
          if (Math.floor(seconds) != Math.floor(seconds - 0.1)) {
            roots.web.hero.damageTarget(
              u.handle,
              30,
              false,
              false,
              ATTACK_TYPE_NORMAL,
              DAMAGE_TYPE_MAGIC,
              WEAPON_TYPE_WHOKNOWS,
            );
          }
          continue;
        }
        roots.held.delete(u);
        roots.web.bound.delete(u);
        RootboundDamageEvent.WEBS.delete(u.id);
      }

      // The root runs from each held enemy to the next
      const bound = [...roots.held.keys()];
      for (let i = 0; i < Math.max(bound.length - 1, roots.joins.length); i++) {
        if (i >= bound.length - 1) {
          DestroyLightning(roots.joins.pop());
          continue;
        }
        const a = bound[i];
        const b = bound[i + 1];
        if (i >= roots.joins.length) {
          roots.joins.push(
            AddLightningEx("SPLK", false, a.x, a.y, 10, b.x, b.y, 10),
          );
        } else {
          MoveLightningEx(roots.joins[i], false, a.x, a.y, 10, b.x, b.y, 10);
        }
      }
    });
    roots.timers.push(seize, tend);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const roots = this.roots.get(itemId);
    this.roots.delete(itemId);
    if (roots == null) return;
    for (const t of roots.timers) TimerUtils.releaseTimer(t);
    for (const join of roots.joins) DestroyLightning(join);
    for (const u of roots.held.keys()) RootboundDamageEvent.WEBS.delete(u.id);
  }
}
