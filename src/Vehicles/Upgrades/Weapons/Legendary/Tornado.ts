import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { Globals } from "../../../../Utility/Globals";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { Race } from "../../../../Game/Race";
import { AreaBurn } from "../../../../Utility/AreaBurn";

export class Tornado extends WeaponUpgrade {
  public readonly rarity = VehicleUpgradeRarity.LEGENDARY;
  public readonly race = Race.NIGHT_ELF;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNTornado.blp";
  public readonly cost = 500;
  public readonly cooldown = 16;
  public readonly itemTypeId = FourCC("I00X");
  public readonly description = (
    level: number,
  ) => `Summons a fierce tornado that slows enemy units' movement, randomly tosses enemy ground units into the air and damages all nearby enemies.

Damage: |cffffcc0025 - 180|r
Cooldown (damage): |cffffcc001s|r
Cooldown (summon): |cffffcc0016s|r
Area of Effect (damage): |cffffcc00500|r
Area of Effect (cyclone): |cffffcc00275|r
Targets: |cffffcc00air & ground|r
Damage type: |cffffcc00spell|r`;

  private readonly timers = new Map<number, Timer>();
  private readonly tornadoUnitTypeId: number = FourCC("n001");
  private readonly itemTornadoMap = new Map<number, Unit>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);

    t.start(this.cooldown, true, () => {
      this.spawnTornado(vehicle, owner, itemId, weaponIndex);
    });

    this.spawnTornado(vehicle, owner, itemId, weaponIndex);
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

    const tornado = this.itemTornadoMap.get(itemId);
    this.itemTornadoMap.delete(itemId);
    if (tornado == null) return;

    tornado.kill();
  }

  private spawnTornado(
    vehicle: Vehicle,
    owner: MapPlayer,
    itemId: number,
    weaponIndex: number,
  ) {
    const { x, y } = vehicle.unit;
    const tornado = Unit.create(owner, this.tornadoUnitTypeId, x, y);
    tornado.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 10);
    // Every second of its 10, 60 to enemy units within 125 of it and 20 out
    // to 650 (an AreaBurn, so overlapping tornadoes add up; its damage aura,
    // A001, deals nothing)
    AreaBurn.start({
      source: tornado,
      around: tornado,
      rings: [
        { radius: 125, damage: 90 },
        { radius: 500, damage: 30 },
      ],
      every: 1,
      ticks: 10,
      air: true,
      ground: true,
    });
    this.itemTornadoMap.set(itemId, tornado);

    tornado.issueOrderAt(
      "move",
      x + RandomNumberGenerator.random(-500, 500),
      y + RandomNumberGenerator.random(-500, 500),
    );

    vehicle.unit.startAbilityCooldown(
      weaponDummyAbilityIds[weaponIndex],
      this.cooldown,
    );
  }
}
