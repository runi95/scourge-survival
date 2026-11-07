import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Snare {
  unit: Unit;
  // Seconds until it is armed
  arming: number;
}

interface Snares {
  snares: Snare[];
  timers: Timer[];
}

// Every 3 seconds a snare (n01B, 30 s) under the hero, up to 4 (the oldest
// goes), armed 2 s later. An enemy ground unit within 175 of an armed snare
// springs it: the net catches it, and every 0.25 s spreads to the enemy unit
// nearest any it holds (within 250) that it doesn't hold yet, up to 6. Every
// enemy caught takes 120 and is held (paused) for 3 s
export class Tangle extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I09M");
  public readonly merchantItemTypeId = FourCC("I09N");
  public readonly recipe: number[] = [FourCC("I003"), FourCC("I05G")];

  private readonly sets = new Map<number, Snares>();
  private readonly snareUnitId: number = FourCC("n01B");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const set: Snares = { snares: [], timers: [] };
    this.sets.set(itemId, set);

    const lay = TimerUtils.newTimer();
    lay.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      if (set.snares.length >= 4) {
        const oldest = set.snares.shift();
        if (oldest.unit.isAlive()) oldest.unit.kill();
      }
      const unit = Unit.create(owner, this.snareUnitId, hero.x, hero.y, 270);
      unit.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 30);
      set.snares.push({ unit, arming: 2 });
    });

    const watch = TimerUtils.newTimer();
    watch.start(0.25, true, () => {
      const hero = vehicle.unit;
      for (let i = set.snares.length - 1; i >= 0; i--) {
        const snare = set.snares[i];
        if (!snare.unit.isAlive()) {
          set.snares.splice(i, 1);
          continue;
        }
        snare.arming -= 0.25;
        if (snare.arming > 0) continue;
        const first = this.nearest(
          snare.unit.x,
          snare.unit.y,
          175,
          owner,
          [],
          true,
        );
        if (first == null) continue;

        set.snares.splice(i, 1);
        Effect.create(
          "Abilities/Spells/Orc/Ensnare/EnsnareMissile.mdl",
          snare.unit.x,
          snare.unit.y,
        ).destroy();
        snare.unit.kill();
        this.tangle(hero, owner, first);
      }
    });
    set.timers.push(lay, watch);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const set = this.sets.get(itemId);
    this.sets.delete(itemId);
    if (set == null) return;
    for (const t of set.timers) TimerUtils.releaseTimer(t);
    for (const snare of set.snares) {
      if (snare.unit.isAlive()) snare.unit.kill();
    }
    set.snares.length = 0;
  }

  // The net spreads from enemy to enemy, up to 6
  private tangle(hero: Unit, owner: MapPlayer, first: Unit) {
    const caught: Unit[] = [];
    const ropes: lightning[] = [];
    const catchOne = (u: Unit, from: Unit | undefined) => {
      caught.push(u);
      if (from != null) {
        ropes.push(
          AddLightningEx("LEAS", false, from.x, from.y, 40, u.x, u.y, 40),
        );
      }
      hero.damageTarget(
        u.handle,
        120,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (!u.isAlive()) return;
      BlzPauseUnitEx(u.handle, true);
      const net = Effect.createAttachment(
        "Abilities/Spells/Orc/Ensnare/ensnareTarget.mdl",
        u,
        "origin",
      );
      const release = TimerUtils.newTimer();
      release.start(3, false, () => {
        TimerUtils.releaseTimer(release);
        net.destroy();
        BlzPauseUnitEx(u.handle, false);
      });
    };
    catchOne(first, undefined);

    const t = TimerUtils.newTimer();
    t.start(0.25, true, () => {
      let next: Unit | undefined;
      let from: Unit | undefined;
      let nearest = 0;
      if (caught.length < 6) {
        for (const c of caught) {
          const u = this.nearest(c.x, c.y, 250, owner, caught, false);
          if (u == null) continue;
          const d = (u.x - c.x) ** 2 + (u.y - c.y) ** 2;
          if (next == null || d < nearest) {
            next = u;
            from = c;
            nearest = d;
          }
        }
      }
      if (next != null) {
        catchOne(next, from);
        return;
      }
      // Done spreading: the ropes go with the last net
      TimerUtils.releaseTimer(t);
      const fade = TimerUtils.newTimer();
      fade.start(3, false, () => {
        TimerUtils.releaseTimer(fade);
        for (const rope of ropes) DestroyLightning(rope);
      });
    });
  }

  private nearest(
    x: number,
    y: number,
    range: number,
    owner: MapPlayer,
    skip: Unit[],
    groundOnly: boolean,
  ): Unit | undefined {
    let target: Unit | undefined;
    let nearest = 0;
    const at = Point.create(x, y);
    const grp = Group.fromRange(range, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (groundOnly && u.isUnitType(UNIT_TYPE_FLYING)) return;
      if (skip.indexOf(u) >= 0) return;

      const d = (u.x - x) ** 2 + (u.y - y) ** 2;
      if (target == null || d < nearest) {
        target = u;
        nearest = d;
      }
    });
    grp.destroy();
    at.destroy();
    return target;
  }
}
