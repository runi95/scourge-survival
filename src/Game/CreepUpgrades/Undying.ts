import { CreepUpgrade } from "./CreepUpgrade";

export class Undying extends CreepUpgrade {
  public readonly upgradeTypeId: number = FourCC("R00I");
  public readonly maxLevel: number = 1;
  public readonly icon: string =
    "ReplaceableTextures/CommandButtons/BTNReincarnation.blp";
  public readonly description = () =>
    "Gives all units but Gargoyles and bosses the |cffffcc00Undying|r ability:|n- When killed, comes back to life after 5 seconds. Can only happen once every 240 seconds.";
}
