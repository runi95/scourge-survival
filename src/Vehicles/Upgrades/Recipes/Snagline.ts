import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const HALF_PI = Math.PI / 2;

interface Line {
  // Seconds left on the enemies in nets
  nets: Map<Unit, number>;
  timers: Timer[];
}

// Every second a net (A042: held 3 s, flyers pulled down) at a random enemy
// within 800 that isn't netted. Every 3 seconds a shockwave (A00B: 50 along
// 1000, 1000 a second) at the nearest netted enemy (or nearest enemy). When
// one gets to a netted enemy on its line it splits into two more, at right
// angles to it; each net splits one family of waves only once
export class Snagline extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I080");
  public readonly merchantItemTypeId = FourCC("I081");
  public readonly recipe: number[] = [FourCC("I002"), FourCC("I05G")];

  private readonly lines = new Map<number, Line>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly shockwaveAbilityId: number = FourCC("A00B");
  private readonly ensnareAbilityId: number = FourCC("A042");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const line: Line = { nets: new Map<Unit, number>(), timers: [] };
    this.lines.set(itemId, line);

    const throwing = TimerUtils.newTimer();
    throwing.start(1, true, () => {
      const hero = vehicle.unit;
      for (const [u, left] of [...line.nets]) {
        if (left <= 1 || !u.isAlive()) line.nets.delete(u);
        else line.nets.set(u, left - 1);
      }
      const free = this.enemies(hero, owner).filter((u) => !line.nets.has(u));
      if (free.length === 0) return;
      const target = free[RandomNumberGenerator.random(0, free.length - 1)];
      const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
      dummy.addAbility(this.ensnareAbilityId);
      dummy.issueTargetOrder("ensnare", target);
      line.nets.set(target, 3);
    });

    const waves = TimerUtils.newTimer();
    waves.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      let target: Unit | undefined;
      let nearest = 0;
      for (const u of this.enemies(hero, owner)) {
        const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
        const netted = line.nets.has(u);
        const targetNetted = target != null && line.nets.has(target);
        if (targetNetted && !netted) continue;
        if (target == null || (netted && !targetNetted) || d < nearest) {
          target = u;
          nearest = d;
        }
      }
      if (target == null) return;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.wave(
        owner,
        line,
        hero.x,
        hero.y,
        Atan2(target.y - hero.y, target.x - hero.x),
        new Set<Unit>(),
      );
    });
    line.timers.push(throwing, waves);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const line = this.lines.get(itemId);
    this.lines.delete(itemId);
    if (line == null) return;
    for (const t of line.timers) TimerUtils.releaseTimer(t);
  }

  private enemies(hero: Unit, owner: MapPlayer): Unit[] {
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
    return enemies;
  }

  private wave(
    owner: MapPlayer,
    line: Line,
    x: number,
    y: number,
    radians: number,
    snagged: Set<Unit>,
  ) {
    const ca = Math.cos(radians);
    const sa = Math.sin(radians);
    const dummy = Unit.create(owner, this.dummyUnitId, x, y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
    dummy.addAbility(this.shockwaveAbilityId);
    dummy.issueOrderAt("shockwave", x + 400 * ca, y + 400 * sa);

    for (const u of line.nets.keys()) {
      if (snagged.has(u)) continue;
      const along = (u.x - x) * ca + (u.y - y) * sa;
      const across = -(u.x - x) * sa + (u.y - y) * ca;
      if (along < 0 || along > 1000) continue;
      if (across < -100 || across > 100) continue;

      snagged.add(u);
      const reach = TimerUtils.newTimer();
      reach.start(along / 1000, false, () => {
        TimerUtils.releaseTimer(reach);
        for (const turn of [radians + HALF_PI, radians - HALF_PI]) {
          this.wave(owner, line, u.x, u.y, turn, snagged);
        }
      });
    }
  }
}
