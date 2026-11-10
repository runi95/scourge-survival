import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";
import { Globals } from "../../../Utility/Globals";

interface Stake {
  spear: Effect;
  x: number;
  y: number;
  // The wire to the stake before it
  wire: lightning | undefined;
}

interface Web {
  stakes: Stake[];
  // When each enemy last set off a wire
  tripped: Map<Unit, number>;
  time: number;
  timers: Timer[];
}

// Every 1.5 seconds a poisoned spear (u01S: 15 + slow poison) at a random
// enemy ground unit within 600; it stays stuck in the ground where the enemy
// stood. A tripwire runs between the last 4 spears, from each to the next (3
// wires). An enemy ground unit within 60 of a wire sets it off, at most once
// a second: 30 and another poisoned spear from the wire
export class Tripwires extends WeaponUpgradeRecipe {
  public readonly cooldown = 1.5;
  public readonly itemTypeId = FourCC("I0DG");
  public readonly merchantItemTypeId = FourCC("I0DH");
  public readonly recipe: number[] = [FourCC("I05O"), FourCC("I003")];

  private readonly webs = new Map<number, Web>();
  private readonly spearUnitId: number = FourCC("u01S");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const web: Web = { stakes: [], tripped: new Map(), time: 0, timers: [] };
    this.webs.set(itemId, web);

    const thrower = TimerUtils.newTimer();
    thrower.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      const enemies = this.prey(hero, owner);
      if (enemies.length == 0) return;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const target =
        enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
      this.spear(owner, hero.x, hero.y, target);

      const spear = Effect.create(
        "Abilities/Weapons/Dryadmissile/Dryadmissile.mdl",
        target.x,
        target.y,
      );
      spear.z = 40;
      spear.setPitch(-1.3);
      const stake: Stake = { spear, x: target.x, y: target.y, wire: undefined };
      const last = web.stakes[web.stakes.length - 1];
      if (last != null) {
        stake.wire = AddLightningEx(
          "SPLK",
          false,
          last.x,
          last.y,
          30,
          stake.x,
          stake.y,
          30,
        );
      }
      web.stakes.push(stake);
      if (web.stakes.length <= 4) return;

      // The oldest spear goes, and with it the wire to the one after it
      const [old] = web.stakes.splice(0, 1);
      this.remove(old);
      const first = web.stakes[0];
      if (first.wire != null) DestroyLightning(first.wire);
      first.wire = undefined;
    });

    const watch = TimerUtils.newTimer();
    watch.start(0.1, true, () => {
      web.time += 0.1;
      if (web.stakes.length < 2) return;
      const hero = vehicle.unit;
      for (const u of this.prey(hero, owner, 1400)) {
        const last = web.tripped.get(u);
        if (last != null && web.time - last < 1) continue;

        for (let i = 1; i < web.stakes.length; i++) {
          const a = web.stakes[i - 1];
          const b = web.stakes[i];
          // The point of the wire nearest the enemy
          const wx = b.x - a.x;
          const wy = b.y - a.y;
          const length = wx * wx + wy * wy;
          let f =
            length == 0 ? 0 : ((u.x - a.x) * wx + (u.y - a.y) * wy) / length;
          f = Math.max(0, Math.min(1, f));
          const px = a.x + f * wx;
          const py = a.y + f * wy;
          if ((u.x - px) ** 2 + (u.y - py) ** 2 > 3600) continue;

          web.tripped.set(u, web.time);
          this.spear(owner, px, py, u);
          hero.damageTarget(
            u.handle,
            30,
            false,
            false,
            ATTACK_TYPE_NORMAL,
            DAMAGE_TYPE_MAGIC,
            WEAPON_TYPE_WHOKNOWS,
          );
          break;
        }
      }
      if (web.tripped.size > 60) web.tripped = new Map();
    });
    web.timers.push(thrower, watch);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const web = this.webs.get(itemId);
    this.webs.delete(itemId);
    if (web == null) return;
    for (const t of web.timers) TimerUtils.releaseTimer(t);
    for (const stake of web.stakes) this.remove(stake);
  }

  private remove(stake: Stake) {
    stake.spear.destroy();
    if (stake.wire != null) DestroyLightning(stake.wire);
    stake.wire = undefined;
  }

  private prey(hero: Unit, owner: MapPlayer, range = 600): Unit[] {
    const enemies: Unit[] = [];
    const grp = Group.fromRange(range, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      enemies.push(u);
    });
    grp.destroy();
    return enemies;
  }

  // A Dryad's spear from there: its attack carries the slow poison
  private spear(owner: MapPlayer, x: number, y: number, target: Unit) {
    const dummy = Unit.create(owner, this.spearUnitId, x, y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
    dummy.issueTargetOrder("attack", target);
  }
}
