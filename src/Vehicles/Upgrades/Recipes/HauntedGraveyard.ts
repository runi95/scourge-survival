import { Effect, Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { SkeletonWarriors } from "../../../Utility/SkeletonWarriors";
import { WeaponTimers } from "../../../Utility/WeaponTimers";

const MULT = Math.PI / 180;

export class HauntedGraveyard extends WeaponUpgradeRecipe {
  public readonly cooldown = 14;
  public readonly itemTypeId = FourCC("I0BG");
  public readonly merchantItemTypeId = FourCC("I0BH");
  public readonly recipe: number[] = [FourCC("I05K"), FourCC("I05K")];

  private readonly timers = new WeaponTimers();
  private readonly itemSkeletons = new Map<number, Unit[]>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    SkeletonWarriors.addGraveyard(owner);

    const summon = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const { x, y } = vehicle.unit;
      const skeletons = (this.itemSkeletons.get(itemId) ?? []).filter((s) =>
        s.isAlive(),
      );
      for (let i = 0; i < 2; i++) {
        const radians = RandomNumberGenerator.random(0, 359) * MULT;
        const wx = x + 150 * Math.cos(radians);
        const wy = y + 150 * Math.sin(radians);
        Effect.create(
          "Abilities/Spells/Orc/RaiseDead/feralspirittarget.mdl",
          wx,
          wy,
        ).destroy();
        const skeleton = SkeletonWarriors.create(owner, wx, wy);
        skeleton.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 20);
        skeleton.setAnimation("birth");
        skeleton.queueAnimation("stand");
        skeletons.push(skeleton);
      }
      this.itemSkeletons.set(itemId, skeletons);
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

    const skeletons = this.itemSkeletons.get(itemId) ?? [];
    this.itemSkeletons.delete(itemId);
    for (const skeleton of skeletons) {
      if (skeleton.isAlive()) skeleton.kill();
    }

    // After the kills, so the skeletons die in the model they had
    SkeletonWarriors.removeGraveyard(owner);
  }
}
