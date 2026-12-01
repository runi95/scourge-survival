import { Effect, Item, MapPlayer, Timer } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { TreantSummons } from "../../../Utility/TreantSummons";

const MULT = Math.PI / 180;

export class TreantGrove extends WeaponUpgradeRecipe {
  public readonly cooldown = 20;
  public readonly itemTypeId = FourCC("I0EO");
  public readonly merchantItemTypeId = FourCC("I0EP");
  public readonly recipe: number[] = [FourCC("I05N"), FourCC("I05N")];

  private readonly timers = new Map<number, Timer>();
  private readonly unitTypeId: number = FourCC("e007");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const tick = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const hx = vehicle.unit.x;
      const hy = vehicle.unit.y;
      for (let i = 0; i < 4; i++) {
        const radians = RandomNumberGenerator.random(0, 359) * MULT;
        const sx = hx + 200 * Math.cos(radians);
        const sy = hy + 200 * Math.sin(radians);
        Effect.create(
          "Abilities/Spells/NightElf/EntanglingRoots/EntanglingRootsTarget.mdl",
          sx,
          sy,
        ).destroy();
        const summoned = TreantSummons.create(
          owner,
          sx,
          sy,
          undefined,
          this.unitTypeId,
        );
        summoned.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 15);
      }
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, tick);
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
  }
}
