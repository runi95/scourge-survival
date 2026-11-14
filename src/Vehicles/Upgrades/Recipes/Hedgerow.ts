import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

interface Hedge {
  // The middle of the hedge and half of it along its length
  x: number;
  y: number;
  dx: number;
  dy: number;
  left: number;
  bushes: Effect[];
  // Every enemy it has caught
  caught: Set<Unit>;
}

interface Grove {
  hedge: Hedge | undefined;
  timers: Timer[];
}

// Every 6 seconds a thorny hedge, 500 long, grows for 5 s straight across
// the way of the enemy ground unit within 800 nearest the hero, through
// where it stands (at least 150 from the hero). Every enemy ground unit that
// comes within 60 of it is caught once: roots hold it there (A046, Entangling
// Roots: 2.5 s, 50 a second). Twice a second a poisoned spear (u01S: 15, -25%
// movement for 2 s) flies over the hedge at an enemy it holds, or at the
// enemy nearest the hero within 600 when it holds none
export class Hedgerow extends WeaponUpgradeRecipe {
  public readonly cooldown = 6;
  public readonly itemTypeId = FourCC("I0EI");
  public readonly merchantItemTypeId = FourCC("I0EJ");
  public readonly recipe: number[] = [FourCC("I05O"), FourCC("I05P")];

  private readonly groves = new Map<number, Grove>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly spearUnitId: number = FourCC("u01S");
  private readonly rootsAbilityId: number = FourCC("A046");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const grove: Grove = { hedge: undefined, timers: [] };
    this.groves.set(itemId, grove);
    const hero = vehicle.unit;

    const grows = TimerUtils.newTimer();
    grows.start(this.cooldown, true, () => {
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const nearest = this.nearest(hero, owner, 800, true);
      if (nearest == null) return;
      this.wither(grove);
      grove.hedge = this.grow(hero, nearest);
    });

    const catches = TimerUtils.newTimer();
    catches.start(0.25, true, () => {
      const { hedge } = grove;
      if (hedge == null) return;
      hedge.left -= 0.25;
      if (hedge.left <= 0) {
        this.wither(grove);
        return;
      }
      this.catch(owner, hedge);
    });

    const throws = TimerUtils.newTimer();
    throws.start(0.5, true, () => {
      const held: Unit[] = [];
      for (const u of grove.hedge?.caught ?? []) {
        if (u.isAlive() && u.isVisible(owner)) held.push(u);
      }
      const target =
        held.length > 0
          ? held[RandomNumberGenerator.random(0, held.length - 1)]
          : this.nearest(hero, owner, 600, false);
      if (target == null) return;
      const spear = Unit.create(owner, this.spearUnitId, hero.x, hero.y);
      spear.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
      spear.issueTargetOrder("attack", target);
    });
    grove.timers.push(grows, catches, throws);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const grove = this.groves.get(itemId);
    this.groves.delete(itemId);
    if (grove == null) return;
    for (const t of grove.timers) TimerUtils.releaseTimer(t);
    this.wither(grove);
  }

  private nearest(
    hero: Unit,
    owner: MapPlayer,
    range: number,
    ground: boolean,
  ): Unit | undefined {
    let nearest: Unit | undefined;
    let best = range * range;
    const grp = Group.fromRange(range, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (ground && u.isUnitType(UNIT_TYPE_FLYING)) return;
      if (!u.isVisible(owner)) return;

      const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
      if (d >= best) return;
      best = d;
      nearest = u;
    });
    grp.destroy();
    return nearest;
  }

  // Across the way from the hero to the enemy, through the enemy
  private grow(hero: Unit, enemy: Unit): Hedge {
    const angle = Atan2(enemy.y - hero.y, enemy.x - hero.x);
    const distance = Math.max(
      150,
      Math.sqrt((enemy.x - hero.x) ** 2 + (enemy.y - hero.y) ** 2),
    );
    const x = hero.x + distance * Math.cos(angle);
    const y = hero.y + distance * Math.sin(angle);
    const dx = 250 * Math.cos(angle + Math.PI / 2);
    const dy = 250 * Math.sin(angle + Math.PI / 2);
    const bushes: Effect[] = [];
    for (let i = -3; i <= 3; i++) {
      const bush = Effect.create(
        `Doodads/Northrend/Plants/North_Thorns/North_Thorns${RandomNumberGenerator.random(0, 6)}.mdl`,
        x + (dx * i) / 3 + GetRandomReal(-15, 15),
        y + (dy * i) / 3 + GetRandomReal(-15, 15),
      );
      bush.scale = GetRandomReal(0.7, 0.9);
      bush.setYaw(GetRandomReal(0, 2 * Math.PI));
      bushes.push(bush);
    }
    return { x, y, dx, dy, left: 5, bushes, caught: new Set() };
  }

  private wither(grove: Grove) {
    const { hedge } = grove;
    if (hedge == null) return;
    for (const bush of hedge.bushes) bush.destroy();
    grove.hedge = undefined;
  }

  // Every enemy ground unit within 60 of the hedge it hasn't caught yet
  private catch(owner: MapPlayer, hedge: Hedge) {
    const at = Point.create(hedge.x, hedge.y);
    const grp = Group.fromRange(310, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;
      if (hedge.caught.has(u)) return;

      // How far along the hedge it is (-1 to 1) and how far off it
      const ux = u.x - hedge.x;
      const uy = u.y - hedge.y;
      const along = Math.max(
        -1,
        Math.min(1, (ux * hedge.dx + uy * hedge.dy) / (250 * 250)),
      );
      const ox = ux - along * hedge.dx;
      const oy = uy - along * hedge.dy;
      if (ox * ox + oy * oy > 60 * 60) return;

      hedge.caught.add(u);
      const dummy = Unit.create(owner, this.dummyUnitId, u.x, u.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.addAbility(this.rootsAbilityId);
      dummy.issueTargetOrder("entanglingroots", u);
    });
    grp.destroy();
    at.destroy();
  }
}
