import { Vehicle } from "../../../Vehicle";
import { VehicleUpgrade } from "../../../VehicleUpgrade";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { levelUpStr } from "../../LevelUpStr";
import { shortenCooldown } from "../../../Abilities/AdeptTraining";

export class AdeptTraining extends VehicleUpgrade {
  public readonly name = "Adept Training";
  public readonly rarity = VehicleUpgradeRarity.COMMON;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNPriestAdept.blp";
  public readonly cost = 75;
  public readonly maxLevel = 5;
  public readonly description = (level: number) =>
    `Reduces spell cooldown by ${levelUpStr(level, 10)}%`;

  public applyUpgrade(vehicle: Vehicle): void {
    const adeptTrainingLevel = vehicle.upgradeMap.get(this.name);
    for (const [ability, abilityLevel] of vehicle.skillMap) {
      shortenCooldown(vehicle, ability, abilityLevel, adeptTrainingLevel);
    }
  }
}
