import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import {
  BoobyTrapDamageEvent,
  BoobyTrapWatch,
} from "../../../Utility/DamageEngine/DamageEvents/BoobyTrapDamageEvent";

interface Trap {
  watch: BoobyTrapWatch;
  heroId: number;
  timer: Timer;
}

// The hero is booby-trapped: an attack an enemy lands on it sets the charge
// off (BoobyTrapDamageEvent): 110 to every enemy unit within 300 of the hero,
// each crippled (A03P: -50% movement speed, slower and weaker attacks, 3 s).
// It re-arms 2.5 seconds later; a blow before then does nothing
export class BoobyTrap extends WeaponUpgradeRecipe {
  public readonly cooldown = 2.5;
  public readonly itemTypeId = FourCC("I050");
  public readonly merchantItemTypeId = FourCC("I051");
  public readonly recipe: number[] = [FourCC("I04O")];

  private readonly traps = new Map<number, Trap>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly crippleAbilityId: number = FourCC("A03P");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const heroId = vehicle.unit.id;
    const watch: BoobyTrapWatch = { struck: false };
    const watches = BoobyTrapDamageEvent.WATCHES.get(heroId) ?? [];
    watches.push(watch);
    BoobyTrapDamageEvent.WATCHES.set(heroId, watches);

    // Ticks (0.1 s) until it re-arms
    let rearm = 0;
    const timer = TimerUtils.newTimer();
    this.traps.set(itemId, { watch, heroId, timer });
    timer.start(0.1, true, () => {
      if (rearm > 0) {
        rearm--;
        watch.struck = false;
        return;
      }
      if (!watch.struck) return;
      watch.struck = false;
      // (re-armed on the tick its cooldown ends)
      rearm = Math.round(this.cooldown / 0.1) - 1;
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.blast(hero, owner);
    });
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const trap = this.traps.get(itemId);
    this.traps.delete(itemId);
    if (trap == null) return;
    TimerUtils.releaseTimer(trap.timer);
    const watches = (
      BoobyTrapDamageEvent.WATCHES.get(trap.heroId) ?? []
    ).filter((w) => w !== trap.watch);
    if (watches.length > 0) {
      BoobyTrapDamageEvent.WATCHES.set(trap.heroId, watches);
    } else {
      BoobyTrapDamageEvent.WATCHES.delete(trap.heroId);
    }
  }

  private blast(hero: Unit, owner: MapPlayer) {
    Effect.create(
      "Objects/Spawnmodels/Other/NeutralBuildingExplosion/NeutralBuildingExplosion.mdl",
      hero.x,
      hero.y,
    ).destroy();
    const grp = Group.fromRange(300, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      hero.damageTarget(
        u.handle,
        110,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (!u.isAlive()) return;
      const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.addAbility(this.crippleAbilityId);
      dummy.issueTargetOrder(OrderId.Cripple, u);
    });
    grp.destroy();
  }
}
