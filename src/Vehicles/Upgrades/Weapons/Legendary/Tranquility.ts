import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../../Utility/Globals";
import { Race } from "../../../../Game/Race";

// At pickup and every 40 s a dummy at the hero channels Tranquility (A06E)
// for 12 s: light rains within 800 of where the hero stood, healing the hero
// and the player's other units there 25 a second. It only heals: Corrupted
// Tranquility is the one that burns
export class Tranquility extends WeaponUpgrade {
  public readonly name = "Tranquility";
  public readonly rarity = VehicleUpgradeRarity.LEGENDARY;
  public readonly race = Race.NIGHT_ELF;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNTranquility.blp";
  public readonly cost = 500;
  public readonly cooldown = 40;
  public readonly itemTypeId = FourCC("I0FC");
  public readonly description = (
    _level: number,
  ) => `Every 40 seconds a rain of light falls around your hero for 12 seconds, healing your hero and your other units in it.

Healing: |cffffcc0025 per second|r
Cooldown: |cffffcc0040s|r
Area of effect: |cffffcc00800|r
Duration: |cffffcc0012s|r
Targets: |cffffcc00your units|r`;

  private readonly timers = new Map<number, Timer>();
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
      dummy.issueImmediateOrder(OrderId.Tranquility);
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, rain);
    rain();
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
}
