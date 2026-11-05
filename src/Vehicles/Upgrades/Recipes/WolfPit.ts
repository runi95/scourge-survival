import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Pit {
  unit: Unit;
  // Seconds until it is armed, and of its catch left
  arming: number;
  held: number;
  caught: Unit | undefined;
}

interface Pits {
  pits: Pit[];
  // Enemies that just climbed out, and for how long they can't fall in again
  wary: Map<Unit, number>;
  timers: Timer[];
}

// Every 3 seconds a pit (n022, 30 s) under the hero, up to 5 (the oldest goes).
// Armed 2 s later, the nearest enemy ground unit within 200 that isn't wary
// falls in: hidden and paused for 3 s, taking 75 every 0.5 s. Then it comes
// back out and is wary for 6 s. If it dies there, a wolf (o004, 20 s) comes out
// instead
export class WolfPit extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I09C");
  public readonly merchantItemTypeId = FourCC("I09D");
  public readonly recipe: number[] = [FourCC("I05I"), FourCC("I003")];

  private readonly sets = new Map<number, Pits>();
  private readonly pitUnitId: number = FourCC("n022");
  private readonly wolfUnitId: number = FourCC("o004");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const set: Pits = {
      pits: [],
      wary: new Map<Unit, number>(),
      timers: [],
    };
    this.sets.set(itemId, set);

    const dig = TimerUtils.newTimer();
    dig.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      // The oldest pit without a catch goes
      if (set.pits.length >= 5) {
        const oldest = set.pits.find((p) => p.caught == null);
        if (oldest == null) return;
        set.pits.splice(set.pits.indexOf(oldest), 1);
        oldest.unit.kill();
      }
      const unit = Unit.create(owner, this.pitUnitId, hero.x, hero.y, 270);
      unit.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 30);
      set.pits.push({ unit, arming: 2, held: 0, caught: undefined });
    });

    const watch = TimerUtils.newTimer();
    watch.start(0.5, true, () => {
      for (const [u, left] of [...set.wary]) {
        if (left <= 0.5) set.wary.delete(u);
        else set.wary.set(u, left - 0.5);
      }
      for (let i = set.pits.length - 1; i >= 0; i--) {
        const pit = set.pits[i];
        if (pit.caught != null) {
          if (!this.maul(vehicle.unit, owner, set, pit)) continue;
          set.pits.splice(i, 1);
          pit.unit.kill();
          continue;
        }
        if (!pit.unit.isAlive()) {
          set.pits.splice(i, 1);
          continue;
        }
        pit.arming -= 0.5;
        if (pit.arming > 0) continue;
        const prey = this.nearest(pit.unit, owner, set);
        if (prey == null) continue;
        this.fallIn(pit, prey);
      }
    });
    set.timers.push(dig, watch);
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
    for (const pit of set.pits) {
      if (pit.caught != null) this.climbOut(pit);
      if (pit.unit.isAlive()) pit.unit.kill();
    }
    set.pits.length = 0;
  }

  private nearest(pit: Unit, owner: MapPlayer, set: Pits): Unit | undefined {
    let nearest: Unit | undefined;
    let nearestDist = 0;
    const at = Point.create(pit.x, pit.y);
    const grp = Group.fromRange(200, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.show) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;
      if (set.wary.has(u)) return;

      const d = (u.x - pit.x) ** 2 + (u.y - pit.y) ** 2;
      if (nearest == null || d < nearestDist) {
        nearest = u;
        nearestDist = d;
      }
    });
    grp.destroy();
    at.destroy();
    return nearest;
  }

  private fallIn(pit: Pit, prey: Unit) {
    pit.caught = prey;
    pit.held = 3;
    // Stays with the pit however long it lasted
    pit.unit.pauseTimedLife(true);
    Effect.create(
      "Objects/Spawnmodels/Undead/ImpaleTargetDust/ImpaleTargetDust.mdl",
      pit.unit.x,
      pit.unit.y,
    ).destroy();
    prey.show = false;
    prey.paused = true;
  }

  // Returns whether the pit is done
  private maul(hero: Unit, owner: MapPlayer, set: Pits, pit: Pit): boolean {
    const prey = pit.caught;
    if (!prey.isAlive()) {
      Effect.create(
        "Abilities/Spells/Orc/FeralSpirit/feralspirittarget.mdl",
        pit.unit.x,
        pit.unit.y,
      ).destroy();
      const wolf = Unit.create(owner, this.wolfUnitId, pit.unit.x, pit.unit.y);
      wolf.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 20);
      pit.caught = undefined;
      return true;
    }
    hero.damageTarget(
      prey.handle,
      75,
      false,
      false,
      ATTACK_TYPE_NORMAL,
      DAMAGE_TYPE_NORMAL,
      WEAPON_TYPE_WHOKNOWS,
    );
    pit.held -= 0.5;
    if (pit.held > 0 || !prey.isAlive()) return false;
    set.wary.set(prey, 6);
    this.climbOut(pit);
    return true;
  }

  private climbOut(pit: Pit) {
    const prey = pit.caught;
    pit.caught = undefined;
    if (!prey.isAlive()) return;
    prey.show = true;
    prey.paused = false;
    prey.x = pit.unit.x;
    prey.y = pit.unit.y;
  }
}
