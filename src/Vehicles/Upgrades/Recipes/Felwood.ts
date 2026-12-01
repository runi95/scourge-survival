import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { TreantSummons } from "../../../Utility/TreantSummons";

const MULT = Math.PI / 180;

export class Felwood extends WeaponUpgradeRecipe {
  public readonly cooldown = 15;
  public readonly itemTypeId = FourCC("I0EK");
  public readonly merchantItemTypeId = FourCC("I0EL");
  public readonly recipe: number[] = [FourCC("I05N"), FourCC("I05O")];

  private readonly timers = new Map<number, Timer>();
  private readonly itemTreants = new Map<number, Unit[]>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    TreantSummons.addFelwood(owner);

    const summon = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const { x, y } = vehicle.unit;
      // Earlier Treants can still be up
      const treants = (this.itemTreants.get(itemId) ?? []).filter((t) =>
        t.isAlive(),
      );
      for (let i = 0; i < 2; i++) {
        const radians = RandomNumberGenerator.random(0, 359) * MULT;
        const tx = x + 150 * Math.cos(radians);
        const ty = y + 150 * Math.sin(radians);
        Effect.create(
          "Objects/Spawnmodels/NightElf/EntBirthTarget/EntBirthTarget.mdl",
          tx,
          ty,
        ).destroy();
        const treant = TreantSummons.create(owner, tx, ty);
        treant.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 15);
        treant.setAnimation("birth");
        treant.queueAnimation("stand");
        treants.push(treant);
      }
      this.itemTreants.set(itemId, treants);
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, summon);
    summon();
  }

  public onDrop(
    _vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const t = this.timers.get(itemId);
    this.timers.delete(itemId);
    TimerUtils.releaseTimer(t);

    const treants = this.itemTreants.get(itemId) ?? [];
    this.itemTreants.delete(itemId);
    for (const treant of treants) {
      if (treant.isAlive()) treant.kill();
    }

    TreantSummons.removeFelwood(owner);
  }
}
