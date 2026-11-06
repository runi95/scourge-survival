import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Tree {
  unit: Unit;
  branches: number;
  scale: number;
}

interface Grove {
  trees: Tree[];
  timers: Timer[];
}

// Every 10 seconds 2 Treants (e003: 42, 300 life). Every 1.25 seconds each one
// hurls a branch (u02R: 40, poison A045) at the nearest enemy within 600 of it
// and is 10% smaller. After 6 branches it falls apart
export class Deadwood extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I0EK");
  public readonly merchantItemTypeId = FourCC("I0EL");
  public readonly recipe: number[] = [FourCC("I05N"), FourCC("I05O")];

  private readonly groves = new Map<number, Grove>();
  private readonly treantUnitId: number = FourCC("e003");
  private readonly branchUnitId: number = FourCC("u02R");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const grove: Grove = { trees: [], timers: [] };
    this.groves.set(itemId, grove);

    const summon = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      for (let i = 0; i < 2; i++) {
        const radians = RandomNumberGenerator.random(0, 359) * MULT;
        const x = hero.x + 150 * Math.cos(radians);
        const y = hero.y + 150 * Math.sin(radians);
        const unit = Unit.create(owner, this.treantUnitId, x, y);
        unit.setAnimation("birth");
        unit.queueAnimation("stand");
        grove.trees.push({
          unit,
          branches: 6,
          scale: BlzGetUnitRealField(unit.handle, UNIT_RF_SCALING_VALUE),
        });
      }
    };
    summon();
    const summons = TimerUtils.newTimer();
    summons.start(this.cooldown, true, summon);

    const hurls = TimerUtils.newTimer();
    hurls.start(1.25, true, () => {
      for (let i = grove.trees.length - 1; i >= 0; i--) {
        const tree = grove.trees[i];
        if (!tree.unit.isAlive()) {
          grove.trees.splice(i, 1);
          continue;
        }
        const target = this.nearest(tree.unit, owner);
        if (target == null) continue;
        this.hurl(owner, tree, target);
        if (tree.branches > 0) continue;
        grove.trees.splice(i, 1);
        tree.unit.kill();
      }
    });
    grove.timers.push(summons, hurls);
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
    for (const tree of grove.trees) {
      if (tree.unit.isAlive()) tree.unit.kill();
    }
    grove.trees.length = 0;
  }

  private nearest(tree: Unit, owner: MapPlayer): Unit | undefined {
    let target: Unit | undefined;
    let nearest = 0;
    const grp = Group.fromRange(600, tree.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      const d = (u.x - tree.x) ** 2 + (u.y - tree.y) ** 2;
      if (target == null || d < nearest) {
        target = u;
        nearest = d;
      }
    });
    grp.destroy();
    return target;
  }

  private hurl(owner: MapPlayer, tree: Tree, target: Unit) {
    const { unit } = tree;
    tree.branches--;
    const scale = tree.scale * (0.4 + 0.1 * tree.branches);
    unit.setScale(scale, scale, scale);
    Effect.createAttachment(
      "Objects/Spawnmodels/NightElf/NEDeathSmall/NEDeathSmall.mdl",
      unit,
      "chest",
    ).destroy();
    const branch = Unit.create(owner, this.branchUnitId, unit.x, unit.y);
    branch.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
    branch.issueTargetOrder("attack", target);
  }
}
