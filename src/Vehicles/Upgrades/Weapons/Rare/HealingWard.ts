import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../../Utility/Globals";
import { Race } from "../../../../Game/Race";

// On purchase and every 30 seconds a Healing Ward (o00G: the Witch Doctor's
// ward, invulnerable) is put down at the hero for 20 s. Its aura (A06Q, the
// game's Healing Ward aura) heals the hero and the player's other units
// within 600 of it 2% of their most life a second (not those at full life).
// No damage: a way for the hero to heal (Bloodfire gives nothing back)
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
  ) => `Every 30 seconds a healing ward is put down at your hero for 20 seconds. It heals your hero and your other units around it.

Healing: |cffffcc002% of maximum life per second|r
Cooldown: |cffffcc0030s|r
Area of effect: |cffffcc00600|r
Duration: |cffffcc0020s|r
Targets: |cffffcc00your units|r`;

  private readonly timers = new Map<number, Timer>();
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

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, place);
    place();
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

    const ward = this.wards.get(itemId);
    this.wards.delete(itemId);
    if (ward != null && ward.isAlive()) ward.kill();
  }
}
