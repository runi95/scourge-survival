import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";

const MULT = Math.PI / 180;

export class MortarTeam extends WeaponUpgradeRecipe {
  public readonly cooldown = 15;
  public readonly itemTypeId = FourCC("I01M");
  public readonly merchantItemTypeId = FourCC("I01N");
  public readonly recipe: number[] = [FourCC("I000"), FourCC("I00M")];

  private readonly timers = new Map<number, Timer>();
  private readonly mortarTeamUnitTypeId: number = FourCC("h006");
  private readonly itemMortarTeamMap = new Map<number, Unit>();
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

    // Seconds since the last team, a new one at 0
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
        const mortarTeam = Unit.create(
          owner,
          this.mortarTeamUnitTypeId,
          x + 300 * Math.cos(radian),
          y + 300 * Math.sin(radian),
        );
        mortarTeam.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 14);
        this.itemMortarTeamMap.set(itemId, mortarTeam);

        vehicle.unit.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
      }

      this.itemIterations.set(
        itemId,
        iterations >= this.cooldown - 1 ? 0 : iterations + 1,
      );
      // (left to its timed life near its end)
      if (iterations === 12) this.itemMortarTeamMap.delete(itemId);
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

    const mortarTeam = this.itemMortarTeamMap.get(itemId);
    if (mortarTeam == null) return;

    mortarTeam.kill();
  }
}
