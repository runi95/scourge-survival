import { TimerUtils } from "../../../../Utility/TimerUtils";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgrade } from "../../../VehicleUpgrade";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { levelUpStr } from "../../LevelUpStr";
import { Race } from "../../../../Game/Race";

export class TrollRegeneration extends VehicleUpgrade {
  public readonly name = "Troll Regeneration";
  public readonly rarity = VehicleUpgradeRarity.COMMON;
  public readonly race = Race.ORC;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNRegenerate.blp";
  public readonly cost = 150;
  public readonly maxLevel = 5;
  public readonly description = (level: number) =>
    `Regenerates ${levelUpStr(
      level,
      10,
    )} hit points per second while not moving`;

  public applyUpgrade(vehicle: Vehicle): void {
    if (vehicle.upgradeMap.get(this.name) !== 1) return;

    let prevX = vehicle.unit.x;
    let prevY = vehicle.unit.y;
    TimerUtils.newTimer().start(1, true, () => {
      const { x, y } = vehicle.unit;
      if (prevX !== x || prevY !== y) {
        prevX = x;
        prevY = y;
        return;
      }

      const trollRegenerationLevel = vehicle.upgradeMap.get(this.name);
      vehicle.unit.life += 10 * trollRegenerationLevel;
    });
  }
}
