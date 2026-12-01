import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../../Utility/Globals";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";

const MULT = Math.PI / 180;

export class PocketFactory extends WeaponUpgrade {
  public readonly name = "Pocket Factory";
  public readonly rarity = VehicleUpgradeRarity.COMMON;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNPocketFactory.blp";
  public readonly cooldown = 90;
  public readonly itemTypeId = FourCC("I00O");
  public readonly cost = 150;
  public readonly description = (
    level: number,
  ) => `Builds a Pocket Factory near your hero that turns out Clockwerk Goblins. They fight for you and explode when they die.

Damage: |cffffcc0012 - 14|r (goblin), |cffffcc0045 - 100|r (explosion)
Goblins: |cffffcc001 every 5s|r
Cooldown: |cffffcc0090s|r
Area of effect: |cffffcc00250|r (explosion)
Duration: |cffffcc0030s|r (factory), |cffffcc0010s|r (goblin)
Health: |cffffcc00500|r (factory), |cffffcc0080|r (goblin)
Targets: |cffffcc00ground only!|r
Damage type: |cffffcc00normal|r (goblin), |cffffcc00spell|r (explosion)`;

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly pocketFactoryAbilityId: number = FourCC("A01C");
  private readonly itemIterations = new Map<number, number>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    // 2 s ticks; starts on the last one so the first tick spawns
    const ticks = this.cooldown / 2;
    this.itemIterations.set(itemId, ticks - 1);

    const tick = () => {
      const iterations = this.itemIterations.get(itemId);
      if (iterations == null) {
        TimerUtils.releaseTimer(t);
        return;
      }

      if (iterations < ticks - 1) {
        this.itemIterations.set(itemId, iterations + 1);
        return;
      }

      this.itemIterations.set(itemId, 0);

      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const { x, y } = vehicle.unit;
      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.addAbility(this.pocketFactoryAbilityId);

      const radians = RandomNumberGenerator.random(0, 359) * MULT;
      dummy.issueOrderAt(
        "summonfactory",
        x + 400 * Math.cos(radians),
        y + 400 * Math.sin(radians),
      );
    };

    t.start(2, true, tick);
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
    this.itemIterations.delete(itemId);
  }
}
