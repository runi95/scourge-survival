import { Vehicle } from "./Vehicle";
import { VehicleUpgradeRarity } from "./VehicleUpgradeRarity";
import type { Race } from "../Game/Race";

export abstract class VehicleUpgrade {
  public readonly name: string = this.constructor.name;
  public readonly maxLevel: number | null = null;
  public readonly isWeapon: boolean = false;
  public abstract readonly rarity: VehicleUpgradeRarity;
  public abstract readonly icon: string;
  public abstract readonly cost: number;
  public abstract readonly description: (level: number) => string;
  public abstract applyUpgrade(vehicle: Vehicle): void;

  public readonly race?: Race = undefined;

  // At level 1 adds the ability hidden, kept through Metamorphosis; after that
  // raises it to the upgrade's level
  protected levelHiddenAbility(vehicle: Vehicle, abilityId: number): void {
    const level = vehicle.upgradeMap.get(this.name);
    if (level === 1) {
      vehicle.unit.addAbility(abilityId);
      vehicle.unit.hideAbility(abilityId, true);
      vehicle.unit.makeAbilityPermanent(true, abilityId);
    } else {
      vehicle.unit.setAbilityLevel(abilityId, level);
    }
  }
}
