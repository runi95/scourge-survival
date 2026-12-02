import { Effect, Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { TreantSummons } from "../../../Utility/TreantSummons";
import { WeaponTimers } from "../../../Utility/WeaponTimers";

const MULT = Math.PI / 180;

export class Felwood extends WeaponUpgradeRecipe {
  public readonly cooldown = 22;
  public readonly itemTypeId = FourCC("I0EK");
  public readonly merchantItemTypeId = FourCC("I0EL");
  public readonly recipe: number[] = [FourCC("I05N"), FourCC("I05O")];

  private readonly timers = new WeaponTimers();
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

    this.timers.start(itemId, this.cooldown, summon);
    summon();
  }

  public onDrop(
    _vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    this.timers.release(itemId);

    const treants = this.itemTreants.get(itemId) ?? [];
    this.itemTreants.delete(itemId);
    for (const treant of treants) {
      if (treant.isAlive()) treant.kill();
    }

    TreantSummons.removeFelwood(owner);
  }
}
