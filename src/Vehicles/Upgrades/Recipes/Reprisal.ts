import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import {
  ReprisalDamageEvent,
  ReprisalWatch,
} from "../../../Utility/DamageEngine/DamageEvents/ReprisalDamageEvent";

// Every 1.5 seconds a storm hammer (A04G: 80, 1 s stun, 1000 a second) at the
// enemy that last struck the hero if it is alive within 800, otherwise the
// nearest enemy within 800. Where it lands an explosion hits every enemy
// within 150 + 10 per blow taken since the last hammer for 80 + 10 per blow,
// up to 8 blows
export class Reprisal extends WeaponUpgradeRecipe {
  public readonly cooldown = 1.5;
  public readonly itemTypeId = FourCC("I06W");
  public readonly merchantItemTypeId = FourCC("I06X");
  public readonly recipe: number[] = [FourCC("I00V"), FourCC("I05D")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly hammerAbilityId: number = FourCC("A04G");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const watch: ReprisalWatch = { attacker: undefined, blows: 0 };
    ReprisalDamageEvent.WATCHES.set(vehicle.unit.id, watch);

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      const target = this.targetOf(hero, owner, watch);
      if (target == null) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const heat = Math.min(8, watch.blows);
      watch.blows = 0;
      watch.attacker = undefined;

      const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 3);
      dummy.addAbility(this.hammerAbilityId);
      dummy.issueTargetOrder("thunderbolt", target);

      const d = Math.sqrt((target.x - hero.x) ** 2 + (target.y - hero.y) ** 2);
      const land = TimerUtils.newTimer();
      land.start(d / 1000, false, () => {
        TimerUtils.releaseTimer(land);
        this.explode(hero, owner, target.x, target.y, heat);
      });
    });
  }

  public onDrop(
    vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const t = this.timers.get(itemId);
    this.timers.delete(itemId);
    TimerUtils.releaseTimer(t);
    ReprisalDamageEvent.WATCHES.delete(vehicle.unit.id);
  }

  private targetOf(
    hero: Unit,
    owner: MapPlayer,
    watch: ReprisalWatch,
  ): Unit | undefined {
    const { attacker } = watch;
    if (
      attacker != null &&
      attacker.isAlive() &&
      (attacker.x - hero.x) ** 2 + (attacker.y - hero.y) ** 2 <= 800 * 800
    ) {
      return attacker;
    }
    let nearest: Unit | undefined;
    let nearestDistance = 0;
    const grp = Group.fromRange(800, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
      if (nearest == null || d < nearestDistance) {
        nearest = u;
        nearestDistance = d;
      }
    });
    grp.destroy();
    return nearest;
  }

  private explode(
    hero: Unit,
    owner: MapPlayer,
    x: number,
    y: number,
    heat: number,
  ) {
    const blast = Effect.create(
      "Abilities/Weapons/FireBallMissile/FireBallMissile.mdl",
      x,
      y,
    );
    blast.scale = 1 + 0.2 * heat;
    blast.destroy();
    const at = Point.create(x, y);
    const grp = Group.fromRange(150 + 10 * heat, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      hero.damageTarget(
        u.handle,
        80 + 10 * heat,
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
