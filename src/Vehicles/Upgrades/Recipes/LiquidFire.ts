import { Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Trail {
  // Its patches still burning
  patches: Unit[];
  burn: Timer;
  // Dropped: it burns on until its last patch is out
  dropped: boolean;
}

// A patch of fire (u00D) under the hero for 10 s, one at once and then every
// 0.5 s once the hero has moved 50 since the last one. Every second each
// enemy ground unit within 125 of any of one item's patches takes 50 once,
// however many of them it stands in; another item's patches burn it again.
// (The patches' damage aura, A01J, deals nothing: the game's would let no two
// patches burn a unit, of one item or of two)
export class LiquidFire extends WeaponUpgradeRecipe {
  public readonly cooldown = 0.5;
  public readonly itemTypeId = FourCC("I00P");
  public readonly merchantItemTypeId = FourCC("I01B");
  public readonly recipe: number[] = [FourCC("I005"), FourCC("I003")];

  private readonly timers = new Map<number, Timer>();
  private readonly trails = new Map<number, Trail>();
  private readonly unitPositions = new Map<number, [number, number]>();
  private readonly dummyUnitId: number = FourCC("u00D");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);

    const trail: Trail = {
      patches: [],
      burn: TimerUtils.newTimer(),
      dropped: false,
    };
    this.trails.set(itemId, trail);
    trail.burn.start(1, true, () => this.burn(trail, owner));

    const lay = () => {
      const { x, y } = vehicle.unit;
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      // (none yet at the first tick, at once: a patch wherever the hero is)
      const unitPosition = this.unitPositions.get(itemId);
      if (unitPosition == null) {
        this.unitPositions.set(itemId, [x, y]);
      } else {
        const [prevX, prevY] = unitPosition;
        const dist = Math.sqrt(Math.pow(x - prevX, 2) + Math.pow(y - prevY, 2));
        if (dist < 50) return;

        unitPosition[0] = x;
        unitPosition[1] = y;
      }

      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 10);
      trail.patches.push(dummy);
    };
    t.start(this.cooldown, true, lay);
    lay();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const t = this.timers.get(itemId);
    this.timers.delete(itemId);
    TimerUtils.releaseTimer(t);
    this.unitPositions.delete(itemId);

    const trail = this.trails.get(itemId);
    this.trails.delete(itemId);
    if (trail != null) trail.dropped = true;
  }

  private burn(trail: Trail, owner: MapPlayer) {
    trail.patches = trail.patches.filter((p) => p.isAlive());
    if (trail.patches.length === 0) {
      if (trail.dropped) TimerUtils.releaseTimer(trail.burn);
      return;
    }

    const burned = new Set<Unit>();
    for (const patch of trail.patches) {
      const { x, y } = patch;
      const at = Point.create(x, y);
      // Wider than the patch: a big unit is reached by its edge
      const grp = Group.fromRange(125 + 150, at);
      grp.for((u) => {
        if (burned.has(u)) return;
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (u.isUnitType(UNIT_TYPE_FLYING)) return;
        if (u.isUnitType(UNIT_TYPE_MAGIC_IMMUNE)) return;
        if (!u.inRange(x, y, 125)) return;

        burned.add(u);
        patch.damageTarget(
          u.handle,
          50,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();
      at.destroy();
    }
  }
}
