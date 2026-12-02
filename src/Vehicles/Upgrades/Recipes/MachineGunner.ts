import { Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponTimers } from "../../../Utility/WeaponTimers";

const MULT = Math.PI / 180;

export class MachineGunner extends WeaponUpgradeRecipe {
  public readonly cooldown = 15;
  public readonly itemTypeId = FourCC("I02O");
  public readonly merchantItemTypeId = FourCC("I02N");
  public readonly recipe: number[] = [FourCC("I006"), FourCC("I00M")];

  private readonly timers = new WeaponTimers();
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
    // Forgotten at 12 s, before his 14 s timed life is over
    this.itemSeconds.set(itemId, 0);
    const tick = () => {
      const seconds = this.itemSeconds.get(itemId);
      if (seconds == null) {
        this.timers.release(itemId);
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
    this.timers.start(itemId, 1, tick);
    tick();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    this.timers.release(itemId);
    this.itemSeconds.delete(itemId);

    const machineGunner = this.itemMachineGunnerMap.get(itemId);
    this.itemMachineGunnerMap.delete(itemId);
    if (machineGunner == null) return;

    machineGunner.kill();
  }
}
