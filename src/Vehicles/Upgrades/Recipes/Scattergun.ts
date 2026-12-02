import { Effect, Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponTimers } from "../../../Utility/WeaponTimers";

const MULT = Math.PI / 180;

export class Scattergun extends WeaponUpgradeRecipe {
  public readonly cooldown = 2;
  public readonly itemTypeId = FourCC("I03B");
  public readonly merchantItemTypeId = FourCC("I03C");
  public readonly recipe: number[] = [];

  private readonly timers = new WeaponTimers();
  private readonly scattergunUnitTypeId: number = FourCC("u011");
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
    this.itemIterations.set(itemId, 0);
    const tick = () => {
      const iterations = this.itemIterations.get(itemId);
      if (iterations == null) {
        this.timers.release(itemId);
        return;
      }

      // Ticks of 0.5 s
      this.itemIterations.set(itemId, (iterations + 1) % (this.cooldown / 0.5));
      if (iterations === 0) {
        const { x, y } = vehicle.unit;
        const radian = RandomNumberGenerator.random(0, 359) * MULT;
        const radius = RandomNumberGenerator.random(150, 350);
        const dx = radius * Math.cos(radian) + x;
        const dy = radius * Math.sin(radian) + y;
        this.itemToDestinationMap.set(itemId, [dx, dy]);
        Effect.create(
          "Abilities/Spells/NightElf/Blink/BlinkTarget.mdl",
          dx,
          dy,
        ).destroy();
      } else if (iterations === 1) {
        const destination = this.itemToDestinationMap.get(itemId);
        if (destination == null) return;

        const [dx, dy] = destination;
        this.itemToDestinationMap.delete(itemId);
        this.itemRiflemanMap.set(
          itemId,
          Unit.create(owner, this.scattergunUnitTypeId, dx, dy),
        );

        vehicle.unit.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
      } else if (iterations === 3) {
        const rifleman = this.itemRiflemanMap.get(itemId);
        if (rifleman == null) return;

        Effect.create(
          "Abilities/Spells/NightElf/Blink/BlinkCaster.mdl",
          rifleman.x,
          rifleman.y,
        ).destroy();
        rifleman.destroy();
        this.itemRiflemanMap.delete(itemId);
      }
    };
    this.timers.start(itemId, 0.5, tick);
    tick();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    this.timers.release(itemId);
    this.itemIterations.delete(itemId);
    this.itemToDestinationMap.delete(itemId);

    const rifleman = this.itemRiflemanMap.get(itemId);
    this.itemRiflemanMap.delete(itemId);
    if (rifleman == null) return;

    rifleman.destroy();
  }
}
