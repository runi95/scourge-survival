import { MapPlayer } from "w3ts";

export abstract class CreepUpgrade {
  public readonly name: string = this.constructor.name;
  public abstract readonly upgradeTypeId: number;
  public abstract readonly description: (level: number) => string;
  public abstract readonly icon: string;
  // Its research's levels in the map (Levels)
  public readonly maxLevel: number = 10;

  // Raises the research to this level; one it has passed already stays
  public apply(scourgePlayer: MapPlayer, level: number): void {
    if (scourgePlayer.getTechCount(this.upgradeTypeId, true) >= level) return;
    scourgePlayer.setTechResearched(this.upgradeTypeId, level);
  }
}
