import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Wisp {
  unit: Unit;
  flames: Effect;
  prey: Unit | undefined;
  timers: Timer[];
}

// A wisp (n023): 45 a second to every enemy within 250 of it. Every 1.5 seconds
// a spear (u01S: 15, poison A045) at the enemy within 800 of the hero nearest
// the wisp, other than the one it clings to. The wisp flies to the speared
// enemy at 500 a second, or back to the hero with no enemy in range
export class WillOTheWisp extends WeaponUpgradeRecipe {
  public readonly cooldown = 1.5;
  public readonly itemTypeId = FourCC("I0D0");
  public readonly merchantItemTypeId = FourCC("I0D1");
  public readonly recipe: number[] = [FourCC("I05O"), FourCC("I005")];

  private readonly wisps = new Map<number, Wisp>();
  private readonly wispUnitId: number = FourCC("n023");
  private readonly spearUnitId: number = FourCC("u01S");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const hero = vehicle.unit;
    const unit = Unit.create(owner, this.wispUnitId, hero.x, hero.y);
    const wisp: Wisp = {
      unit,
      flames: Effect.createAttachment(
        "Abilities/Spells/NightElf/Immolation/ImmolationTarget.mdl",
        unit,
        "origin",
      ),
      prey: undefined,
      timers: [],
    };
    this.wisps.set(itemId, wisp);

    const flit = TimerUtils.newTimer();
    flit.start(0.05, true, () => {
      const to =
        wisp.prey != null && wisp.prey.isAlive() ? wisp.prey : vehicle.unit;
      const dx = to.x - unit.x;
      const dy = to.y - unit.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= 25) {
        unit.x = to.x;
        unit.y = to.y;
        return;
      }
      unit.x += (25 * dx) / d;
      unit.y += (25 * dy) / d;
    });

    const burn = TimerUtils.newTimer();
    burn.start(1, true, () => {
      const at = Point.create(unit.x, unit.y);
      const grp = Group.fromRange(250, at);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        Effect.createAttachment(
          "Abilities/Spells/NightElf/Immolation/ImmolationDamage.mdl",
          u,
          "head",
        ).destroy();
        vehicle.unit.damageTarget(
          u.handle,
          45,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_NORMAL,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();
      at.destroy();
    });

    const spears = TimerUtils.newTimer();
    spears.start(this.cooldown, true, () => {
      const target = this.nearestToWisp(vehicle.unit, owner, wisp);
      if (target == null) {
        if (wisp.prey != null && !wisp.prey.isAlive()) wisp.prey = undefined;
        return;
      }
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const spear = Unit.create(
        owner,
        this.spearUnitId,
        vehicle.unit.x,
        vehicle.unit.y,
      );
      spear.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
      spear.issueTargetOrder("attack", target);
      wisp.prey = target;
    });
    wisp.timers.push(flit, burn, spears);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const wisp = this.wisps.get(itemId);
    this.wisps.delete(itemId);
    if (wisp == null) return;
    for (const t of wisp.timers) TimerUtils.releaseTimer(t);
    wisp.flames.destroy();
    wisp.unit.destroy();
  }

  private nearestToWisp(
    hero: Unit,
    owner: MapPlayer,
    wisp: Wisp,
  ): Unit | undefined {
    let target: Unit | undefined;
    let nearest = 0;
    let only: Unit | undefined;
    const grp = Group.fromRange(800, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      only = u;
      if (u === wisp.prey) return;

      const d = (u.x - wisp.unit.x) ** 2 + (u.y - wisp.unit.y) ** 2;
      if (target == null || d < nearest) {
        target = u;
        nearest = d;
      }
    });
    grp.destroy();
    // A lone enemy keeps it
    return target ?? only;
  }
}
