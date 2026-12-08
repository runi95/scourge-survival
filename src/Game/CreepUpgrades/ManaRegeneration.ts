import { CreepUpgrade } from "./CreepUpgrade";

export class ManaRegeneration extends CreepUpgrade {
  public readonly name: string = "Mana Regeneration";
  public readonly upgradeTypeId: number = FourCC("R00G");
  public readonly maxLevel: number = 10;
  public readonly icon: string =
    "ReplaceableTextures/CommandButtons/BTNBansheeAdept.blp";
  public readonly description = (level: number) =>
    `Increases mana regeneration by |cffffcc00${(level - 1) * 10}% => ${
      level * 10
    }%|r.`;
}
