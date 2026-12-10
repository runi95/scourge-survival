import { MapPlayer } from "w3ts";
import { TasteForBloodDamageEvent } from "../../Utility/DamageEngine/DamageEvents/TasteForBloodDamageEvent";
import { CreepUpgrade } from "./CreepUpgrade";

export class TasteForBlood extends CreepUpgrade {
  public readonly name: string = "Taste For Blood";
  public readonly upgradeTypeId: number = FourCC("R00H");
  public readonly maxLevel: number = 1;
  public readonly icon: string =
    "ReplaceableTextures/CommandButtons/BTNCannibalize.blp";
  public readonly description = () =>
    "Gives all units the |cffffcc00Taste For Blood|r ability:|n- Every attack that damages the hero permanently increases the attacker's damage by 5, up to 100.";

  public apply(scourgePlayer: MapPlayer, level: number): void {
    TasteForBloodDamageEvent.IS_ENABLED[scourgePlayer.id] = true;
    super.apply(scourgePlayer, level);
  }
}
