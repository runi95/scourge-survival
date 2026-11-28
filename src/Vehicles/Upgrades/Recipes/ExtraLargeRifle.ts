import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";

const MULT = Math.PI / 180;

export class ExtraLargeRifle extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I02F");
  public readonly merchantItemTypeId = FourCC("I02E");
  public readonly recipe: number[] = [FourCC("I00Y")];

  private readonly timers = new Map<number, Timer>();
  private readonly extraLargeRifleUnitTypeId: number = FourCC("u00U");
  private readonly itemRiflemanMap = new Map<number, Unit>();
  private readonly itemIterations = new Map<number, number>();
  private readonly itemToDestinationMap = new Map<number, [number, number]>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    // Seconds since the rifleman last blinked in: where the next blinks in
    // is marked a second before the cooldown is over, and he is gone 3 s
    // after he came (the first mark at once, so he blinks in 1 s later)
    this.itemIterations.set(itemId, this.cooldown - 1);
    const tick = () => {
      const iterations = this.itemIterations.get(itemId);
      if (iterations == null) {
        TimerUtils.releaseTimer(t);
        return;
      }

      if (iterations >= this.cooldown) {
        this.itemIterations.set(itemId, 1);
        const destination = this.itemToDestinationMap.get(itemId);
        if (destination == null) return;

        const [dx, dy] = destination;
        const rifleman = Unit.create(
          owner,
          this.extraLargeRifleUnitTypeId,
          dx,
          dy,
        );
        this.itemRiflemanMap.set(itemId, rifleman);

        vehicle.unit.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );

        this.itemToDestinationMap.delete(itemId);
        return;
      }

      this.itemIterations.set(itemId, iterations + 1);
      if (iterations === 3) {
        const rifleman = this.itemRiflemanMap.get(itemId);
        if (rifleman != null) {
          const { x, y } = rifleman;
          Effect.create(
            "Abilities/Spells/NightElf/Blink/BlinkCaster.mdl",
            x,
            y,
          ).destroy();
          rifleman.destroy();
          this.itemRiflemanMap.delete(itemId);
        }
      }
      // (the last tick before the cooldown is over)
      if (iterations + 1 >= this.cooldown) {
        const { x, y } = vehicle.unit;

        const randomAngle = RandomNumberGenerator.random(0, 359);
        const radian = randomAngle * MULT;
        const radius = RandomNumberGenerator.random(200, 700);
        const dx = radius * Math.cos(radian) + x;
        const dy = radius * Math.sin(radian) + y;
        this.itemToDestinationMap.set(itemId, [dx, dy]);
        Effect.create(
          "Abilities/Spells/NightElf/Blink/BlinkTarget.mdl",
          dx,
          dy,
        ).destroy();
      }
    };
    t.start(1, true, tick);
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
    this.itemToDestinationMap.delete(itemId);

    const rifleman = this.itemRiflemanMap.get(itemId);
    this.itemRiflemanMap.delete(itemId);
    if (rifleman == null) return;

    rifleman.destroy();
  }
}
