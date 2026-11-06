import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Sleeper {
  tree: Effect;
  x: number;
  y: number;
  // Seconds until it can wake
  drowsy: number;
}

interface Grove {
  sleepers: Sleeper[];
  timers: Timer[];
}

// Every 3 seconds a sleeper (a tree effect) on walkable ground 150 from the
// hero, a third of a turn on from the last, unless 5 are set; the item's charges
// show how many are. 1.5 s later the nearest enemy ground unit within 300 wakes
// it: a dagger (A05E: 250 + 30 every 3s for 9s, -50% movement) at that enemy, and
// a Treant (e003: 42, 15 s) in its place
export class Bushwhack extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I0E6");
  public readonly merchantItemTypeId = FourCC("I0E7");
  public readonly recipe: number[] = [FourCC("I05N"), FourCC("I05Q")];

  private readonly groves = new Map<number, Grove>();
  private readonly treantUnitTypeId: number = FourCC("e003");
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly daggerAbilityId: number = FourCC("A05E");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const grove: Grove = { sleepers: [], timers: [] };
    this.groves.set(itemId, grove);
    item.charges = 0;

    let turn = 0;
    const plant = TimerUtils.newTimer();
    plant.start(this.cooldown, true, () => {
      if (grove.sleepers.length >= 5) return;
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      turn = (turn + 120) % 360;
      let x = hero.x;
      let y = hero.y;
      for (let i = 0; i < 12; i++) {
        const radians = (turn + 30 * i) * MULT;
        x = hero.x + 150 * Math.cos(radians);
        y = hero.y + 150 * Math.sin(radians);
        if (!IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)) break;
      }
      Effect.create(
        "Objects/Spawnmodels/NightElf/EntBirthTarget/EntBirthTarget.mdl",
        x,
        y,
      ).destroy();
      const tree = Effect.create(
        "Doodads/Barrens/Plants/Barrens_TreeDoodad/Barrens_TreeDoodad0.mdl",
        x,
        y,
      );
      tree.scale = 0.6;
      grove.sleepers.push({ tree, x, y, drowsy: 1.5 });
      item.charges = grove.sleepers.length;
    });

    const watch = TimerUtils.newTimer();
    watch.start(0.25, true, () => {
      for (let i = grove.sleepers.length - 1; i >= 0; i--) {
        const sleeper = grove.sleepers[i];
        sleeper.drowsy -= 0.25;
        if (sleeper.drowsy > 0) continue;
        const prey = this.nearest(owner, sleeper);
        if (prey == null) continue;
        grove.sleepers.splice(i, 1);
        item.charges = grove.sleepers.length;
        this.wake(owner, sleeper, prey);
      }
    });
    grove.timers.push(plant, watch);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const grove = this.groves.get(itemId);
    this.groves.delete(itemId);
    if (grove == null) return;
    for (const t of grove.timers) TimerUtils.releaseTimer(t);
    for (const sleeper of grove.sleepers) this.remove(sleeper);
    grove.sleepers.length = 0;
    item.charges = 0;
  }

  private remove(sleeper: Sleeper) {
    sleeper.tree.setAlpha(0);
    sleeper.tree.setTimeScale(0);
    sleeper.tree.destroy();
  }

  private nearest(owner: MapPlayer, sleeper: Sleeper): Unit | undefined {
    let prey: Unit | undefined;
    let nearest = 0;
    const at = Point.create(sleeper.x, sleeper.y);
    const grp = Group.fromRange(300, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      const d = (u.x - sleeper.x) ** 2 + (u.y - sleeper.y) ** 2;
      if (prey == null || d < nearest) {
        prey = u;
        nearest = d;
      }
    });
    grp.destroy();
    at.destroy();
    return prey;
  }

  private wake(owner: MapPlayer, sleeper: Sleeper, prey: Unit) {
    this.remove(sleeper);
    const { x, y } = sleeper;
    Effect.create(
      "Objects/Spawnmodels/NightElf/EntBirthTarget/EntBirthTarget.mdl",
      x,
      y,
    ).destroy();
    const dummy = Unit.create(owner, this.dummyUnitId, x, y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 11);
    dummy.addAbility(this.daggerAbilityId);
    dummy.issueTargetOrder("shadowstrike", prey);

    const treant = Unit.create(owner, this.treantUnitTypeId, x, y);
    treant.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 15);
    treant.issueTargetOrder("attack", prey);
  }
}
