import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

interface Staked {
  unit: Unit;
  // Seconds until its net is thrown again
  renew: number;
}

interface Watch {
  staked: Staked[];
  timer: Timer;
}

// While the hero stands still it stakes down one more enemy unit within 500
// every second (the nearest not staked yet), up to 6: A042 (Ensnare, flyers
// pulled down) cast again every 2.5 s, 80 as it is staked and 40 every
// second. Once the hero moves they are all let go
export class Stakeout extends WeaponUpgradeRecipe {
  public readonly cooldown = 1;
  public readonly itemTypeId = FourCC("I09O");
  public readonly merchantItemTypeId = FourCC("I09P");
  public readonly recipe: number[] = [FourCC("I02L"), FourCC("I05G")];

  private readonly watches = new Map<number, Watch>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly netAbilityId: number = FourCC("A042");
  private readonly netBuffIds: number[] = [FourCC("Beng"), FourCC("Bena")];

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const watch: Watch = { staked: [], timer: TimerUtils.newTimer() };
    this.watches.set(itemId, watch);

    let lastX = vehicle.unit.x;
    let lastY = vehicle.unit.y;
    // The first stake on the first look, 0.25 s after pickup, if the hero has
    // not moved by then (a look at once could not tell)
    let still = this.cooldown - 0.25;
    watch.timer.start(0.25, true, () => {
      const hero = vehicle.unit;
      const moved = (hero.x - lastX) ** 2 + (hero.y - lastY) ** 2 > 10 * 10;
      lastX = hero.x;
      lastY = hero.y;
      if (moved) {
        still = 0;
        this.letGo(watch);
        return;
      }

      for (let i = watch.staked.length - 1; i >= 0; i--) {
        if (!watch.staked[i].unit.isAlive()) watch.staked.splice(i, 1);
      }
      still += 0.25;
      const second = still % 1 === 0;
      const stake = still % this.cooldown === 0;
      for (const staked of watch.staked) {
        if (second) this.hurt(hero, staked.unit, 30);
        staked.renew -= 0.25;
        if (staked.renew > 0 || !staked.unit.isAlive()) continue;
        staked.renew = 2.5;
        this.net(owner, staked.unit);
      }
      if (!stake || watch.staked.length >= 6) return;
      const prey = this.nearest(hero, owner, watch);
      if (prey == null) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      watch.staked.push({ unit: prey, renew: 2.5 });
      Effect.create(
        "Abilities/Weapons/huntermissile/huntermissile.mdl",
        prey.x,
        prey.y,
      ).destroy();
      this.hurt(hero, prey, 60);
      this.net(owner, prey);
    });
  }

  private net(owner: MapPlayer, u: Unit) {
    if (!u.isAlive()) return;
    const dummy = Unit.create(owner, this.dummyUnitId, u.x, u.y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
    dummy.addAbility(this.netAbilityId);
    dummy.issueTargetOrder("ensnare", u);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const watch = this.watches.get(itemId);
    this.watches.delete(itemId);
    if (watch == null) return;
    TimerUtils.releaseTimer(watch.timer);
    this.letGo(watch);
  }

  private letGo(watch: Watch) {
    for (const staked of watch.staked) {
      for (const buff of this.netBuffIds) staked.unit.removeAbility(buff);
    }
    watch.staked.length = 0;
  }

  private hurt(hero: Unit, u: Unit, damage: number) {
    if (!u.isAlive()) return;
    hero.damageTarget(
      u.handle,
      damage,
      false,
      false,
      ATTACK_TYPE_PIERCE,
      DAMAGE_TYPE_NORMAL,
      WEAPON_TYPE_WHOKNOWS,
    );
  }

  private nearest(hero: Unit, owner: MapPlayer, watch: Watch) {
    let target: Unit | undefined;
    let nearest = 0;
    const grp = Group.fromRange(500, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (watch.staked.some((s) => s.unit === u)) return;

      const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
      if (target == null || d < nearest) {
        target = u;
        nearest = d;
      }
    });
    grp.destroy();
    return target;
  }
}
