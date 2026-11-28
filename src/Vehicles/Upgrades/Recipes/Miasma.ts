import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Storm {
  funnel: Effect;
  x: number;
  y: number;
  timer: Timer;
}

// A poisoned whirlwind drifts after the largest group within 900 of the hero
// and spins every enemy within 250 of it every 0.5 seconds (40). Every 1.5
// seconds everything in it is poisoned too (a Dryad spear from the dummy u01S:
// 15 + 10 a second for 2s, -25% movement speed)
export class Miasma extends WeaponUpgradeRecipe {
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I0ES");
  public readonly merchantItemTypeId = FourCC("I0ET");
  public readonly recipe: number[] = [FourCC("I00X")];

  private readonly storms = new Map<number, Storm>();
  private readonly spearDummyId: number = FourCC("u01S");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const hero = vehicle.unit;
    const funnel = Effect.create(
      "Abilities/Spells/Other/Tornado/TornadoElementalSmall.mdl",
      hero.x,
      hero.y,
    );
    funnel.setColor(120, 255, 120);
    const storm: Storm = {
      funnel,
      x: hero.x,
      y: hero.y,
      timer: TimerUtils.newTimer(),
    };
    this.storms.set(itemId, storm);

    // (the first tick, at once, spins and poisons and starts the icon)
    let ticks = -1;
    let goal: Unit | undefined;
    const tick = () => {
      ticks++;
      if (ticks % 10 === 1) goal = this.largestGroup(vehicle.unit, owner);
      if (goal != null && !goal.isAlive()) goal = undefined;
      // Drifts at 250 a second after the group, back to the hero with none
      const gx = goal != null ? goal.x : vehicle.unit.x;
      const gy = goal != null ? goal.y : vehicle.unit.y;
      const dx = gx - storm.x;
      const dy = gy - storm.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 0) {
        const step = Math.min(d, 25);
        storm.x += (dx / d) * step;
        storm.y += (dy / d) * step;
        storm.funnel.x = storm.x;
        storm.funnel.y = storm.y;
      }
      // (0.1 s ticks: the icon again every cooldown)
      if (ticks % Math.round(this.cooldown / 0.1) === 0) {
        vehicle.unit.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
      }
      if (ticks % 5 !== 0) return;

      this.spin(vehicle, owner, storm, ticks % 15 === 0);
    };
    storm.timer.start(0.1, true, tick);
    tick();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const storm = this.storms.get(itemId);
    this.storms.delete(itemId);
    if (storm == null) return;
    TimerUtils.releaseTimer(storm.timer);
    storm.funnel.destroy();
  }

  // The visible enemy within 900 of the hero with the most enemies within
  // 300 of it
  private largestGroup(hero: Unit, owner: MapPlayer): Unit | undefined {
    const enemies: Unit[] = [];
    const grp = Group.fromRange(900, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();
    let best: Unit | undefined;
    let most = 0;
    for (const u of enemies) {
      let count = 0;
      for (const other of enemies) {
        const dx = other.x - u.x;
        const dy = other.y - u.y;
        if (dx * dx + dy * dy <= 300 * 300) count++;
      }
      if (count <= most) continue;
      most = count;
      best = u;
    }
    return best;
  }

  // Every enemy within 250 of the whirlwind is spun (40), and now and then
  // poisoned
  private spin(
    vehicle: Vehicle,
    owner: MapPlayer,
    storm: Storm,
    poison: boolean,
  ): void {
    const spun: Unit[] = [];
    const at = Point.create(storm.x, storm.y);
    const grp = Group.fromRange(250, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      spun.push(u);
    });
    grp.destroy();
    at.destroy();

    for (const u of spun) {
      vehicle.unit.damageTarget(
        u.handle,
        40,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (!poison || !u.isAlive()) continue;
      const dummy = Unit.create(owner, this.spearDummyId, storm.x, storm.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.issueTargetOrder("attack", u);
    }
  }
}
