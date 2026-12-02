import { Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../../Utility/Globals";
import { Race } from "../../../../Game/Race";
import { WeaponTimers } from "../../../../Utility/WeaponTimers";

export class HealingWard extends WeaponUpgrade {
  public readonly name = "Healing Ward";
  public readonly rarity = VehicleUpgradeRarity.RARE;
  public readonly race = Race.ORC;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNHealingWard.blp";
  public readonly cost = 300;
  public readonly cooldown = 30;
  public readonly itemTypeId = FourCC("I0GA");
  public readonly description = (
    _level: number,
  ) => `Puts down a healing ward at your hero that heals your hero and your other units around it.

Healing: |cffffcc0030 per second|r
Cooldown: |cffffcc0030s|r
Area of effect: |cffffcc00600|r
Duration: |cffffcc0020s|r
Targets: |cffffcc00your units|r`;

  private readonly timers = new WeaponTimers();
  private readonly wards = new Map<number, Unit>();
  private readonly wardUnitTypeId: number = FourCC("o00G");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const place = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const ward = Unit.create(owner, this.wardUnitTypeId, hero.x, hero.y);
      ward.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 20);
      this.wards.set(itemId, ward);
    };

    this.timers.start(itemId, this.cooldown, place);
    place();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    this.timers.release(itemId);

    const ward = this.wards.get(itemId);
    this.wards.delete(itemId);
    if (ward != null && ward.isAlive()) ward.kill();
  }
}
