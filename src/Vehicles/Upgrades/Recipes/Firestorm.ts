import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { AreaBurn } from "../../../Utility/AreaBurn";

const MULT = Math.PI / 180;

// Every 10 s a burning tornado (n01J) for 10 s. Every second of it, 60 to
// enemy units within 125 of it and 20 out to 650, and its fire 12 within 300
// (AreaBurns, so overlapping Firestorms add up; its damage aura, A076, deals
// nothing and its Permanent Immolation, A03U, only shows the fire)
export class Firestorm extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I0CW");
  public readonly merchantItemTypeId = FourCC("I0CX");
  public readonly recipe: number[] = [FourCC("I00X")];

  private readonly timers = new Map<number, Timer>();
  private readonly unitTypeId: number = FourCC("n01J");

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
      for (let i = 0; i < 1; i++) {
        const radians = RandomNumberGenerator.random(0, 359) * MULT;
        const sx = hx + 50 * Math.cos(radians);
        const sy = hy + 50 * Math.sin(radians);
        const summoned = Unit.create(owner, this.unitTypeId, sx, sy);
        summoned.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 10);
        AreaBurn.start({
          source: summoned,
          around: summoned,
          rings: [
            { radius: 125, damage: 60 },
            { radius: 650, damage: 20 },
          ],
          every: 1,
          ticks: 10,
          air: true,
          ground: true,
        });
        AreaBurn.start({
          source: summoned,
          around: summoned,
          rings: [{ radius: 300, damage: 12 }],
          every: 1,
          ticks: 10,
          air: true,
          ground: true,
        });
        summoned.issueOrderAt(
          "move",
          sx + RandomNumberGenerator.random(-500, 500),
          sy + RandomNumberGenerator.random(-500, 500),
        );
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
