import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { Race } from "../../../../Game/Race";

export class Phoenix extends WeaponUpgrade {
  public readonly name = "Phoenix";
  public readonly rarity = VehicleUpgradeRarity.LEGENDARY;
  public readonly race = Race.HUMAN;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNMarkOfFire.blp";
  public readonly cost = 500;
  public readonly cooldown = 60;
  public readonly itemTypeId = FourCC("I01E");
  public readonly description = (
    _level: number,
  ) => `Summons a phoenix every 60 seconds that fights by your side for 46 seconds. Its fiery attack splashes around its target, and it sets nearby enemies on fire.

Damage (attack): |cffffcc0061 - 75|r
Cooldown (attack): |cffffcc001.4s|r
Damage (phoenix fire): |cffffcc0050 + 5 per second for 10s|r
Cooldown (phoenix fire): |cffffcc000.5s|r
Cooldown (summon): |cffffcc0060s|r
Range: |cffffcc00600|r
Duration: |cffffcc0046s|r
Targets: |cffffcc00air & ground|r
Damage type: |cffffcc00magic|r`;

  private readonly timers = new Map<number, Timer>();
  private readonly phoenixUnitTypeId: number = FourCC("h005");
  private readonly playerPhoenix = new Map<number, Unit>();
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
        const phoenix = Unit.create(
          owner,
          this.phoenixUnitTypeId,
          x + RandomNumberGenerator.random(-250, 250),
          y + RandomNumberGenerator.random(-250, 250),
        );
        phoenix.issueTargetOrder("patrol", vehicle.unit);
        this.playerPhoenix.set(itemId, phoenix);

        vehicle.unit.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
      }

      this.itemIterations.set(itemId, iterations + 1);
      if (iterations === 15) {
        const phoenix = this.playerPhoenix.get(itemId);
        if (phoenix == null) return;

        this.playerPhoenix.delete(itemId);
        phoenix.kill();

        return;
      } else if (iterations >= this.cooldown / 2 - 1) {
        // (2 s ticks: the next one, a cooldown after the last, summons)
        this.itemIterations.set(itemId, 0);
      } else if (iterations > 15) {
        return;
      }

      const { x, y } = vehicle.unit;
      const phoenix = this.playerPhoenix.get(itemId);
      if (phoenix == null) return;
      const dist = Math.sqrt(
        Math.pow(phoenix.x - x, 2) + Math.pow(phoenix.y - y, 2),
      );
      if (dist < 1000) {
        phoenix.issueOrderAt(
          "attack",
          x + RandomNumberGenerator.random(-250, 250),
          y + RandomNumberGenerator.random(-250, 250),
        );
      } else {
        phoenix.issueOrderAt(
          "move",
          x + RandomNumberGenerator.random(-250, 250),
          y + RandomNumberGenerator.random(-250, 250),
        );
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

    const phoenix = this.playerPhoenix.get(itemId);
    this.playerPhoenix.delete(itemId);
    if (phoenix == null) return;
    phoenix.kill();
  }
}
