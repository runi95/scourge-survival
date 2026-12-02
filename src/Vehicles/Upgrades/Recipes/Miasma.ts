import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { densest, enemiesInRange } from "../../../Utility/Enemies";

interface Storm {
  funnel: Effect;
  x: number;
  y: number;
  timer: Timer;
}

export class Miasma extends WeaponUpgradeRecipe {
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I0ES");
  public readonly merchantItemTypeId = FourCC("I0ET");
  public readonly recipe: number[] = [];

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

    // The first tick is 0: spin, poison and icon at once
    let ticks = -1;
    let goal: Unit | undefined;
    const tick = () => {
      ticks++;
      if (ticks % 10 === 1)
        goal = densest(
          enemiesInRange(owner, vehicle.unit.x, vehicle.unit.y, 900),
          300,
        );
      if (goal != null && !goal.isAlive()) goal = undefined;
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

  private spin(
    vehicle: Vehicle,
    owner: MapPlayer,
    storm: Storm,
    poison: boolean,
  ): void {
    const spun = enemiesInRange(owner, storm.x, storm.y, 250, { unseen: true });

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
