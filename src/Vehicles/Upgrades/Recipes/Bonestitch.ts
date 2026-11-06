import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";
import { StunUtils } from "../../../Utility/StunUtils";

// Every second a bolt (u02I: 38 - 42, curses like Shadow Bolt) at a random enemy
// within 600, one without a curse if there is any. Every 3 seconds spikes run
// from the hero (1200 a second) to the nearest cursed enemy ground unit within
// 800 of it, on to the nearest one from there, up to 6: 90 + 10% per curse and a
// 1 s stun to every enemy ground unit within 110 of them, once
export class Bonestitch extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I0BS");
  public readonly merchantItemTypeId = FourCC("I0BT");
  public readonly recipe: number[] = [FourCC("I05J"), FourCC("I001")];

  private readonly timers = new Map<number, Timer[]>();
  private readonly boltUnitTypeId: number = FourCC("u02I");
  private readonly curseAbilityId: number = FourCC("A016");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const bolts = TimerUtils.newTimer();
    bolts.start(1, true, () => {
      const hero = vehicle.unit;
      const target = this.boltTarget(hero, owner);
      if (target == null) return;
      const bolt = Unit.create(owner, this.boltUnitTypeId, hero.x, hero.y);
      bolt.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
      bolt.issueTargetOrder("attack", target);
    });

    const stitches = TimerUtils.newTimer();
    stitches.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      const seam = this.seam(hero, owner);
      if (seam.length === 0) return;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.stitch(hero, owner, seam);
    });
    this.timers.set(itemId, [bolts, stitches]);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const timers = this.timers.get(itemId);
    this.timers.delete(itemId);
    if (timers == null) return;
    for (const t of timers) TimerUtils.releaseTimer(t);
  }

  private boltTarget(hero: Unit, owner: MapPlayer): Unit | undefined {
    const enemies: Unit[] = [];
    const clean: Unit[] = [];
    const grp = Group.fromRange(600, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
      if (u.getAbilityLevel(this.curseAbilityId) === 0) clean.push(u);
    });
    grp.destroy();
    const from = clean.length > 0 ? clean : enemies;
    if (from.length === 0) return undefined;
    return from[RandomNumberGenerator.random(0, from.length - 1)];
  }

  // The cursed enemies in the order the spikes reach them
  private seam(hero: Unit, owner: MapPlayer): Unit[] {
    const cursed: Unit[] = [];
    const grp = Group.fromRange(800, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;
      if (u.getAbilityLevel(this.curseAbilityId) === 0) return;

      cursed.push(u);
    });
    grp.destroy();

    const seam: Unit[] = [];
    let { x, y } = hero;
    while (seam.length < 6 && cursed.length > 0) {
      let closest = 0;
      let nearest = -1;
      for (let i = 0; i < cursed.length; i++) {
        const d = (cursed[i].x - x) ** 2 + (cursed[i].y - y) ** 2;
        if (nearest < 0 || d < nearest) {
          closest = i;
          nearest = d;
        }
      }
      const [next] = cursed.splice(closest, 1);
      seam.push(next);
      x = next.x;
      y = next.y;
    }
    return seam;
  }

  private stitch(hero: Unit, owner: MapPlayer, seam: Unit[]) {
    let { x, y } = hero;
    let next = 0;
    let step = 0;
    const struck = new Set<Unit>();
    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      while (next < seam.length && !seam[next].isAlive()) next++;
      if (next >= seam.length) {
        TimerUtils.releaseTimer(t);
        return;
      }
      const goal = seam[next];
      const dx = goal.x - x;
      const dy = goal.y - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= 36) {
        x = goal.x;
        y = goal.y;
        next++;
      } else {
        x += (36 * dx) / d;
        y += (36 * dy) / d;
      }
      step++;
      if (step % 2 !== 0) return;

      Effect.create(
        "Abilities/Spells/Undead/Impale/ImpaleMissTarget.mdl",
        x,
        y,
      ).destroy();
      const at = Point.create(x, y);
      const grp = Group.fromRange(110, at);
      grp.for((u) => {
        if (struck.has(u)) return;
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (u.isUnitType(UNIT_TYPE_FLYING)) return;

        struck.add(u);
        Effect.create(
          "Abilities/Spells/Undead/Impale/ImpaleHitTarget.mdl",
          u.x,
          u.y,
        ).destroy();
        const curses = u.getAbilityLevel(this.curseAbilityId);
        hero.damageTarget(
          u.handle,
          90 * (1 + 0.1 * curses),
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
        if (u.isAlive()) StunUtils.stunUnit(u.handle, 1);
      });
      grp.destroy();
      at.destroy();
    });
  }
}
