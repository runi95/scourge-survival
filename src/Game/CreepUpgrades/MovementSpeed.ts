import { CreepUpgrade } from "./CreepUpgrade";

export class MovementSpeed extends CreepUpgrade {
  public readonly upgradeTypeId: number = FourCC("R005");
  public readonly icon: string =
    "ReplaceableTextures/CommandButtons/BTNBootsOfSpeed.blp";
  public readonly description = (level: number) =>
    `Increases movement speed by |cffffcc00+${(level - 1) * 25}% => +${
      level * 25
    }%|r.`;
}
