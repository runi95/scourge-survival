import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Grappler {
  goblin: Unit;
  target: Unit | undefined;
  // Swinging over to its target on a vine
  zipping: boolean;
  // Seconds left holding on, once it has grabbed its target
  holding: number;
  vines: Effect | undefined;
}

interface Works {
  factory: Unit | undefined;
  grapplers: Grappler[];
  timers: Timer[];
}

// Every 25 seconds goblins set down a factory (n026) on walkable ground next
// to the hero, replacing the last one. Every 3 seconds it sends out a
// Clockwork Goblin wrapped in vines (n007: 125 life, explodes when it dies,
// A01G) at the enemy ground unit within 800 of the factory nearest to it that
// no other goblin is after. Within 600 of it the goblin lashes a vine onto it
// and swings over (1200 a second) and grabs it: the vines root the enemy
// (A046, Entangling Roots: 2.5 s, 50 a second) and the goblin with it, and
// 2.5 s later the goblin blows up: 60 to every enemy unit within 200 on top
// of its own explosion
export class Grapplers extends WeaponUpgradeRecipe {
  public readonly cooldown = 25;
  public readonly itemTypeId = FourCC("I0CO");
  public readonly merchantItemTypeId = FourCC("I0CP");
  public readonly recipe: number[] = [FourCC("I00O"), FourCC("I05P")];

  private readonly works = new Map<number, Works>();
  private readonly factoryUnitId: number = FourCC("n026");
  private readonly goblinUnitId: number = FourCC("n007");
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly rootsAbilityId: number = FourCC("A046");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const works: Works = { factory: undefined, grapplers: [], timers: [] };
    this.works.set(itemId, works);

    const setUp = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      if (works.factory != null) works.factory.destroy();
      const start = RandomNumberGenerator.random(0, 359);
      let x = hero.x;
      let y = hero.y;
      for (let i = 0; i < 12; i++) {
        const radians = (start + 30 * i) * MULT;
        x = hero.x + 200 * Math.cos(radians);
        y = hero.y + 200 * Math.sin(radians);
        if (!IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)) break;
      }
      works.factory = Unit.create(owner, this.factoryUnitId, x, y, 270);
    };
    setUp();
    const setUps = TimerUtils.newTimer();
    setUps.start(this.cooldown, true, setUp);

    const sends = TimerUtils.newTimer();
    sends.start(3, true, () => {
      const { factory } = works;
      if (factory == null) return;
      const goblin = Unit.create(
        owner,
        this.goblinUnitId,
        factory.x,
        factory.y - 100,
        270,
      );
      const vines = Effect.createAttachment(
        "Abilities/Spells/NightElf/EntanglingRoots/EntanglingRootsTarget.mdl",
        goblin,
        "origin",
      );
      vines.scale = 0.5;
      works.grapplers.push({
        goblin,
        target: undefined,
        zipping: false,
        holding: 0,
        vines,
      });
    });

    const grapples = TimerUtils.newTimer();
    grapples.start(0.1, true, () => this.grapple(vehicle.unit, owner, works));
    works.timers.push(setUps, sends, grapples);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const works = this.works.get(itemId);
    this.works.delete(itemId);
    if (works == null) return;
    for (const t of works.timers) TimerUtils.releaseTimer(t);
    if (works.factory != null) works.factory.destroy();
    for (const grappler of works.grapplers) {
      grappler.vines?.destroy();
      if (grappler.goblin.isAlive()) grappler.goblin.kill();
    }
  }

  private grapple(hero: Unit, owner: MapPlayer, works: Works) {
    for (let i = works.grapplers.length - 1; i >= 0; i--) {
      const grappler = works.grapplers[i];
      const { goblin } = grappler;
      if (!goblin.isAlive()) {
        grappler.vines?.destroy();
        works.grapplers.splice(i, 1);
        continue;
      }

      // Holding on until it blows up
      if (grappler.holding > 0) {
        grappler.holding -= 0.1;
        if (grappler.holding > 0) continue;
        this.blowUp(hero, owner, goblin);
        continue;
      }

      const { target } = grappler;
      if (target == null || !target.isAlive()) {
        grappler.target = this.prey(owner, works);
        if (grappler.target != null) {
          goblin.issueTargetOrder("attack", grappler.target);
        }
        continue;
      }
      if (grappler.zipping) continue;
      const dx = target.x - goblin.x;
      const dy = target.y - goblin.y;
      if (dx * dx + dy * dy > 600 * 600) {
        // Too far for a vine: it walks on
        if (goblin.currentOrder === 0) {
          goblin.issueTargetOrder("attack", target);
        }
        continue;
      }
      this.swing(owner, grappler, target);
    }
  }

  // A vine lashed onto the target, and the goblin swings over to it
  private swing(owner: MapPlayer, grappler: Grappler, target: Unit) {
    const { goblin } = grappler;
    grappler.zipping = true;
    BlzPauseUnitEx(goblin.handle, true);
    const vine = AddLightningEx(
      "LEAS",
      false,
      goblin.x,
      goblin.y,
      60,
      target.x,
      target.y,
      60,
    );

    const t = TimerUtils.newTimer();
    t.start(0.03125, true, () => {
      const dx = target.x - goblin.x;
      const dy = target.y - goblin.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      const there = d <= 80 || !target.isAlive() || !goblin.isAlive();
      if (!there) {
        goblin.x = goblin.x + (Math.min(37.5, d - 70) * dx) / d;
        goblin.y = goblin.y + (Math.min(37.5, d - 70) * dy) / d;
        goblin.facing = Atan2(dy, dx) / MULT;
        MoveLightningEx(
          vine,
          false,
          goblin.x,
          goblin.y,
          60,
          target.x,
          target.y,
          60,
        );
        return;
      }
      TimerUtils.releaseTimer(t);
      DestroyLightning(vine);
      grappler.zipping = false;
      if (!goblin.isAlive()) return;
      if (!target.isAlive()) {
        BlzPauseUnitEx(goblin.handle, false);
        return;
      }

      // Grabbed: both held in place by the vines
      grappler.holding = 2.5;
      const dummy = Unit.create(owner, this.dummyUnitId, goblin.x, goblin.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.addAbility(this.rootsAbilityId);
      dummy.issueTargetOrder("entanglingroots", target);
    });
  }

  // The enemy ground unit nearest the factory that no goblin is after yet
  private prey(owner: MapPlayer, works: Works): Unit | undefined {
    const { factory } = works;
    if (factory == null) return undefined;
    const taken = new Set<Unit>();
    for (const grappler of works.grapplers) {
      if (grappler.target != null) taken.add(grappler.target);
    }

    let prey: Unit | undefined;
    let nearest = 800 * 800;
    const grp = Group.fromRange(800, factory.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;
      if (taken.has(u)) return;

      const d = (u.x - factory.x) ** 2 + (u.y - factory.y) ** 2;
      if (d >= nearest) return;
      nearest = d;
      prey = u;
    });
    grp.destroy();
    return prey;
  }

  private blowUp(hero: Unit, owner: MapPlayer, goblin: Unit) {
    const at = goblin.point;
    const grp = Group.fromRange(200, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      hero.damageTarget(
        u.handle,
        60,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
    grp.destroy();
    at.destroy();
    BlzPauseUnitEx(goblin.handle, false);
    goblin.kill();
  }
}
