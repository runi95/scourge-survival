import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";

const MULT = Math.PI / 180;

export class Tremor extends WeaponUpgradeRecipe {
  public readonly cooldown = 2;
  public readonly itemTypeId = FourCC("I03F");
  public readonly merchantItemTypeId = FourCC("I03G");
  public readonly recipe: number[] = [FourCC("I002")];

  private readonly timers = new Map<number, Timer>();
  private readonly unitPositions = new Map<number, [number, number]>();
  private readonly itemIntervals = new Map<number, number>();
  private readonly itemIterations = new Map<number, number>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly shockwaveAbilityId: number = FourCC("A00P");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    // 0.25 s ticks between shockwaves: the cooldown's worth while the hero
    // moves, half that once it has stood still, a quarter after that (the
    // first shockwave at once: no position to compare with yet, so it counts
    // as moved)
    const moving = this.cooldown / 0.25;
    this.itemIntervals.set(itemId, moving);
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
      const pos = this.unitPositions.get(itemId);
      if (pos != null && pos[0] === x && pos[1] === y) {
        if (interval === moving) {
          interval = moving / 2;
          this.itemIntervals.set(itemId, interval);
        } else if (interval === moving / 2) {
          interval = moving / 4;
          this.itemIntervals.set(itemId, interval);
        }
      } else {
        this.unitPositions.set(itemId, [x, y]);
        interval = moving;
        this.itemIntervals.set(itemId, interval);
      }

      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        0.25 * interval,
      );
      const radians = RandomNumberGenerator.random(0, 359) * MULT;
      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 4);
      dummy.addAbility(this.shockwaveAbilityId);
      dummy.issueOrderAt(
        "shockwave",
        x + 400 * Math.cos(radians),
        y + 400 * Math.sin(radians),
      );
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
