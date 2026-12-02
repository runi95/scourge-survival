import { Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../Utility/Globals";
import { WeaponTimers } from "../../../Utility/WeaponTimers";

export class DevouringSwarm extends WeaponUpgradeRecipe {
  public readonly cooldown = 40;
  public readonly itemTypeId = FourCC("I0FK");
  public readonly merchantItemTypeId = FourCC("I0FL");
  public readonly recipe: number[] = [FourCC("I01Y"), FourCC("I01Y")];

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitTypeId: number = FourCC("u000");
  // Summons u02Z, whose bites heal the hero in LocustSwarmDamageEvent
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

    this.timers.start(itemId, this.cooldown, release);
    release();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    this.timers.release(itemId);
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
