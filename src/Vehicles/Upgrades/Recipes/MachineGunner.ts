import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";

const MULT = Math.PI / 180;

export class MachineGunner extends WeaponUpgradeRecipe {
  public readonly cooldown = 15;
  public readonly itemTypeId = FourCC("I02O");
  public readonly merchantItemTypeId = FourCC("I02N");
  public readonly recipe: number[] = [FourCC("I006"), FourCC("I00M")];

  private readonly timers = new Map<number, Timer>();
  private readonly machineGunnerUnitTypeId: number = FourCC("h00A");
  private readonly itemMachineGunnerMap = new Map<number, Unit>();
  private readonly itemSeconds = new Map<number, number>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);

    // Seconds since the gunner came, from 0 (at once) up to a cooldown; he is
    // forgotten 12 s in, before his 14 s are over
    this.itemSeconds.set(itemId, 0);
    const tick = () => {
      const seconds = this.itemSeconds.get(itemId);
      if (seconds == null) {
        TimerUtils.releaseTimer(t);
        return;
      }

      this.itemSeconds.set(
        itemId,
        seconds + 1 >= this.cooldown ? 0 : seconds + 1,
      );
      if (seconds === 0) {
        const { x, y } = vehicle.unit;
        const randomAngle = RandomNumberGenerator.random(0, 359);
        const radian = randomAngle * MULT;
        const machineGunner = Unit.create(
          owner,
          this.machineGunnerUnitTypeId,
          x + 300 * Math.cos(radian),
          y + 300 * Math.sin(radian),
        );
        machineGunner.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 14);
        machineGunner.setAnimation("birth");
        machineGunner.queueAnimation("stand");
        this.itemMachineGunnerMap.set(itemId, machineGunner);

        vehicle.unit.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
      }

      if (seconds === 12) this.itemMachineGunnerMap.delete(itemId);
    };
    t.start(1, true, tick);
    tick();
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
    this.itemSeconds.delete(itemId);

    const machineGunner = this.itemMachineGunnerMap.get(itemId);
    this.itemMachineGunnerMap.delete(itemId);
    if (machineGunner == null) return;

    machineGunner.kill();
  }
}
