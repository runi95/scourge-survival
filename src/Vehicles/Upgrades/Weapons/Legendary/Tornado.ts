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
  ) => `Summons a tornado that drifts near your hero, hurting and slowing the enemies around it and tossing enemy ground units into the air.

Damage: |cffffcc0090 per second|r (within 125), |cffffcc0030 per second|r (within 500)
Slow: |cffffcc00-60% movement speed|r (within 600)
Toss: |cffffcc004s|r (the nearest ground enemy within 275, every 3s)
Cooldown: |cffffcc0016s|r
Duration: |cffffcc0010s|r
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
    // AreaBurn, so tornadoes stack; its aura (A001) deals nothing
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
