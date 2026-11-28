import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";

const MULT = Math.PI / 180;

// Every 4 seconds a ring of 12 short impales (A064: 120 long, 240) around the
// hero: each runs from one corner of a 12-sided ring 232 from the hero to the
// next, so together they hit every enemy ground unit about 125 to 325 from
// the hero (an enemy is impaled once per ring)
export class ImpalingRing extends WeaponUpgradeRecipe {
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I0A6");
  public readonly merchantItemTypeId = FourCC("I0A7");
  public readonly recipe: number[] = [FourCC("I001"), FourCC("I0F7")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly impaleAbilityId: number = FourCC("A064");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    const ring = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const { x, y } = vehicle.unit;
      const start = RandomNumberGenerator.random(0, 29);
      for (let i = 0; i < 12; i++) {
        const from = (start + i * 30) * MULT;
        const to = (start + i * 30 + 30) * MULT;
        const dummy = Unit.create(
          owner,
          this.dummyUnitId,
          x + 232 * Math.cos(from),
          y + 232 * Math.sin(from),
        );
        dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 4);
        dummy.addAbility(this.impaleAbilityId);
        dummy.issueOrderAt(
          "impale",
          x + 232 * Math.cos(to),
          y + 232 * Math.sin(to),
        );
      }
    };
    t.start(this.cooldown, true, ring);
    ring();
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
