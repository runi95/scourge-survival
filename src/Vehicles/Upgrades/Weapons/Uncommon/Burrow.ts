import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { Globals } from "../../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Race } from "../../../../Game/Race";

export class Burrow extends WeaponUpgrade {
  public readonly rarity = VehicleUpgradeRarity.UNCOMMON;
  public readonly race = Race.ORC;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNTrollBurrow.blp";
  public readonly cost = 200;
  public readonly cooldown = 1;
  public readonly itemTypeId = FourCC("I02L");
  public readonly description = (
    level: number,
  ) => `Throws increasingly more rapid spears at enemies when standing still.

Damage: |cffffcc0020 - 30|r
Cooldown: |cffffcc001/0.5/0.25s|r
Range: |cffffcc00800|r
Targets: |cffffcc00air & ground|r
Damage type: |cffffcc00piercing|r`;

  private readonly timers = new Map<number, Timer>();
  private readonly unitPositions = new Map<number, [number, number]>();
  private readonly itemIntervals = new Map<number, number>();
  private readonly itemIterations = new Map<number, number>();
  private readonly dummyUnitId: number = FourCC("u00W");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    // 0.25 s ticks between spears: the cooldown's worth while the hero moves,
    // half that once it has stood still, a quarter after that
    const moving = this.cooldown / 0.25;
    this.itemIntervals.set(itemId, moving);
    // (so that the first tick, at once, throws)
    this.itemIterations.set(itemId, moving - 1);

    const tick = () => {
      let interval = this.itemIntervals.get(itemId);
      const iterations = this.itemIterations.get(itemId);

      if (iterations < interval - 1) {
        this.itemIterations.set(itemId, iterations + 1);
        return;
      }

      this.itemIterations.set(itemId, 0);

      const { x, y } = vehicle.unit;
      // (none at the first throw: it has nothing to compare with and stays at
      // the slowest rate)
      const pos = this.unitPositions.get(itemId);
      if (pos == null) {
        this.unitPositions.set(itemId, [x, y]);
      } else if (pos[0] === x && pos[1] === y) {
        if (interval === moving) {
          interval = moving / 2;
          this.itemIntervals.set(itemId, interval);
        } else if (interval === moving / 2) {
          interval = moving / 4;
          this.itemIntervals.set(itemId, interval);
        }
      } else {
        pos[0] = x;
        pos[1] = y;
        interval = moving;
        this.itemIntervals.set(itemId, interval);
      }

      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        0.25 * interval,
      );
      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(0.25, true, tick);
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
    this.unitPositions.delete(itemId);
    this.itemIntervals.delete(itemId);
    this.itemIterations.delete(itemId);
  }
}
