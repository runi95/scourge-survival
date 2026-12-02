import { Effect, Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { enemiesInRange } from "../../../Utility/Enemies";

export class ThunderBombs extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I05U");
  public readonly merchantItemTypeId = FourCC("I05V");
  public readonly recipe: number[] = [];

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly abilityId: number = FourCC("A03Z");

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

      const enemies = enemiesInRange(
        owner,
        vehicle.unit.x,
        vehicle.unit.y,
        800,
        { ground: true },
      );

      if (enemies.length === 0) return;

      for (let i = 0; i < 2 && enemies.length > 0; i++) {
        const index = RandomNumberGenerator.random(0, enemies.length - 1);
        const target = enemies[index];
        enemies.splice(index, 1);
        Effect.create(
          "Abilities/Weapons/GyroCopter/GyroCopterImpact.mdl",
          target.x,
          target.y,
        ).destroy();
        {
          const dummy = Unit.create(
            owner,
            this.dummyUnitId,
            target.x,
            target.y,
          );
          dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
          dummy.addAbility(this.abilityId);
          dummy.issueImmediateOrder("thunderclap");
          Effect.create(
            "Abilities/Spells/Human/ThunderClap/ThunderClapCaster.mdl",
            target.x,
            target.y,
          ).destroy();
        }
      }
    };

    this.timers.start(itemId, this.cooldown, tick);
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
  }
}
