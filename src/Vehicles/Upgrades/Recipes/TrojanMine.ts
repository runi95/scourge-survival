import { Item, MapPlayer, Trigger, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { WeaponTimers } from "../../../Utility/WeaponTimers";

export class TrojanMine extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I02D");
  public readonly merchantItemTypeId = FourCC("I02C");
  public readonly recipe: number[] = [FourCC("I003"), FourCC("I05C")];

  private readonly timers = new WeaponTimers();
  private trojanMineTrigger: Trigger;
  private readonly trojanMineUnitTypeId: number = FourCC("n00M");
  private readonly clockwerkGoblinUnitTypeId: number = FourCC("n007");

  public onInitialize(): void {
    this.trojanMineTrigger = Trigger.create();
    this.trojanMineTrigger.registerAnyUnitEvent(EVENT_PLAYER_UNIT_DEATH);
    this.trojanMineTrigger.addAction(() => {
      const mine = Unit.fromEvent();
      if (mine.typeId !== this.trojanMineUnitTypeId) return;

      const { owner, x, y } = mine;
      for (let i = 0; i < 2; i++) {
        const dummy = Unit.create(owner, this.clockwerkGoblinUnitTypeId, x, y);
        dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 12);
      }
    });
  }

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const lay = () => {
      const { x, y } = vehicle.unit;
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const dummy = Unit.create(owner, this.trojanMineUnitTypeId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 180);
    };

    this.timers.start(itemId, this.cooldown, lay);
    lay();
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
}
