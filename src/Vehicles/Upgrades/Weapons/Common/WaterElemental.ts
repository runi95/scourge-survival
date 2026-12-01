import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../../Utility/Globals";
import { Race } from "../../../../Game/Race";

const MULT = Math.PI / 180;

export class WaterElemental extends WeaponUpgrade {
  public readonly name = "Water Elemental";
  public readonly rarity = VehicleUpgradeRarity.COMMON;
  public readonly race = Race.HUMAN;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNSummonWaterElemental.blp";
  public readonly cooldown = 16;
  public readonly itemTypeId = FourCC("I00M");
  public readonly cost = 250;
  public readonly description = (
    level: number,
  ) => `Summons a Water Elemental near your hero that stays where it is and attacks nearby enemies.

Damage: |cffffcc0032 - 40|r
Cooldown: |cffffcc0016s|r
Range: |cffffcc00500|r
Duration: |cffffcc0012s|r
Health: |cffffcc00500|r
Targets: |cffffcc00air & ground|r
Damage type: |cffffcc00piercing|r`;

  private readonly timers = new Map<number, Timer>();
  private readonly waterElementalUnitTypeId: number = FourCC("h002");
  private readonly itemWaterElementalMap = new Map<number, Unit>();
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

    this.itemIterations.set(itemId, 0);
    const tick = () => {
      const iterations = this.itemIterations.get(itemId);
      if (iterations == null) {
        TimerUtils.releaseTimer(t);
        return;
      }

      if (iterations === 0) {
        const { x, y } = vehicle.unit;
        const randomAngle = RandomNumberGenerator.random(0, 359);
        const radian = randomAngle * MULT;
        const waterElemental = Unit.create(
          owner,
          this.waterElementalUnitTypeId,
          x + 300 * Math.cos(radian),
          y + 300 * Math.sin(radian),
        );
        waterElemental.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 12);
        waterElemental.setAnimation("birth");
        waterElemental.queueAnimation("stand");
        this.itemWaterElementalMap.set(itemId, waterElemental);

        vehicle.unit.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
      }

      this.itemIterations.set(itemId, iterations + 1);
      if (iterations === 6) {
        this.itemWaterElementalMap.delete(itemId);
        return;
      } else if (iterations >= this.cooldown / 2 - 1) {
        // 2 s ticks: the next one is a cooldown after the last summon
        this.itemIterations.set(itemId, 0);
      }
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

    const waterElemental = this.itemWaterElementalMap.get(itemId);
    this.itemWaterElementalMap.delete(itemId);
    if (waterElemental == null) return;

    waterElemental.kill();
  }
}
