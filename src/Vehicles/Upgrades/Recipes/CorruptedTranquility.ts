import { Effect, Item, MapPlayer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../Utility/Globals";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { enemiesInRange } from "../../../Utility/Enemies";

export class CorruptedTranquility extends WeaponUpgradeRecipe {
  public readonly cooldown = 40;
  public readonly itemTypeId = FourCC("I0FQ");
  public readonly merchantItemTypeId = FourCC("I0FR");
  public readonly recipe: number[] = [FourCC("I0FC"), FourCC("I0FD")];

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly tranquilityAbilityId: number = FourCC("A06E");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const rain = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const { x, y } = hero;
      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 13);
      dummy.addAbility(this.tranquilityAbilityId);
      if (!dummy.issueImmediateOrder(OrderId.Tranquility)) return;

      let ticks = 0;
      const burn = TimerUtils.newTimer();
      burn.start(1, true, () => {
        ticks++;
        for (const u of enemiesInRange(owner, x, y, 800, { unseen: true })) {
          Effect.create(
            "Abilities/Spells/Undead/DeathCoil/DeathCoilSpecialArt.mdl",
            u.x,
            u.y,
          ).destroy();
          vehicle.unit.damageTarget(
            u.handle,
            80,
            false,
            false,
            ATTACK_TYPE_NORMAL,
            DAMAGE_TYPE_MAGIC,
            WEAPON_TYPE_WHOKNOWS,
          );
        }
        if (ticks >= 12) TimerUtils.releaseTimer(burn);
      });
    };

    this.timers.start(itemId, this.cooldown, rain);
    rain();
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
