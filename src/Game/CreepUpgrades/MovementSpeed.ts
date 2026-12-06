import { CreepUpgrade } from "./CreepUpgrade";

export class MovementSpeed extends CreepUpgrade {
  public readonly name: string = "Movement Speed";
  public readonly upgradeTypeId: number = FourCC("R005");
  public readonly maxLevel: number = 8;
  public readonly icon: string =
    "ReplaceableTextures/CommandButtons/BTNBootsOfSpeed.blp";
  public readonly description = (level: number) =>
    `Increases movement speed by |cffffcc00+${(level - 1) * 10}% => +${
      level * 10
    }%|r.`;
}
