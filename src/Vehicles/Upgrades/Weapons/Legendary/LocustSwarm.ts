import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../../Utility/Globals";
import { Race } from "../../../../Game/Race";

// On purchase and every 40 seconds a dummy at the hero casts Locust Swarm
// (A02G): 20 locusts (u00R: 69 a bite, ground only) feed on enemies within
// 800 of it for 15 s. The dummy is put back on the hero every 0.5 s, as the
// locusts swarm round their caster, and dies 1 s after the swarm. Every bite
// heals the hero for half its damage (LocustSwarmDamageEvent): the ability's
// own damage return would heal the dummy, so it is off
export class LocustSwarm extends WeaponUpgrade {
  public readonly name = "Locust Swarm";
  public readonly rarity = VehicleUpgradeRarity.LEGENDARY;
  public readonly race = Race.UNDEAD;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNLocustSwarm.blp";
  public readonly cost = 500;
  public readonly cooldown = 40;
  public readonly itemTypeId = FourCC("I01Y");
  public readonly description = (
    _level: number,
  ) => `Releases a swarm of locusts around your hero every 40 seconds. The locusts feed on enemy units, and every bite heals your hero for half the damage dealt.

Damage: |cffffcc0069 per bite|r
Healing: |cffffcc0050% of damage dealt|r
Locusts: |cffffcc0020|r
Cooldown: |cffffcc0040s|r
Area of effect: |cffffcc00800|r
Duration: |cffffcc0015s|r
Targets: |cffffcc00ground only!|r
Damage type: |cffffcc00spell|r`;

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitTypeId: number = FourCC("u000");
  private readonly locustSwarmAbilityId: number = FourCC("A02G");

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
    dummy.addAbility(this.locustSwarmAbilityId);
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
