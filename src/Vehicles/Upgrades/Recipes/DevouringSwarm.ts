import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../Utility/Globals";

// Locust Swarm with larger locusts: on purchase and every 40 seconds a dummy
// at the hero casts Devouring Swarm (A06H, Locust Swarm A02G with u02Z): 20
// Devouring Locusts (u02Z: Locust Swarm's u00R at 1.7 scale, more damage a
// bite, ground only) feed on enemies within 800 of it for 15 s. The dummy is
// put back on the hero every 0.5 s and dies 1 s after the swarm. Every bite
// heals the hero for half its damage (LocustSwarmDamageEvent)
export class DevouringSwarm extends WeaponUpgradeRecipe {
  public readonly cooldown = 40;
  public readonly itemTypeId = FourCC("I0FK");
  public readonly merchantItemTypeId = FourCC("I0FL");
  public readonly recipe: number[] = [FourCC("I01Y"), FourCC("I01Y")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitTypeId: number = FourCC("u000");
  private readonly swarmAbilityId: number = FourCC("A06H");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const release = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.releaseSwarm(vehicle, owner);
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, release);
    release();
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
  }

  private releaseSwarm(vehicle: Vehicle, owner: MapPlayer): void {
    const { x, y } = vehicle.unit;
    const dummy = Unit.create(owner, this.dummyUnitTypeId, x, y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 16);
    dummy.addAbility(this.swarmAbilityId);
    dummy.issueImmediateOrder("locustswarm");

    const t = TimerUtils.newTimer();
    t.start(0.5, true, () => {
      if (!dummy.isAlive()) {
        TimerUtils.releaseTimer(t);
        return;
      }

      dummy.x = vehicle.unit.x;
      dummy.y = vehicle.unit.y;
    });
  }
}
