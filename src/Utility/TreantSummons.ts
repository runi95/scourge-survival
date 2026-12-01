import { MapPlayer, Unit } from "w3ts";

export class TreantSummons {
  public static readonly TREANT: number = FourCC("e003");
  public static readonly CORRUPTED_TREANT: number = FourCC("e002");
  public static readonly RESEARCH: number = FourCC("R00F");
  public static readonly FELWOOD_MAP = new Map<number, number>();

  public static corrupted(owner: MapPlayer): boolean {
    return (this.FELWOOD_MAP.get(owner.id) ?? 0) > 0;
  }

  // A Treant of the given type, or a Corrupted Treant while the owner holds a
  // Felwood
  public static create(
    owner: MapPlayer,
    x: number,
    y: number,
    face?: number,
    unitTypeId: number = TreantSummons.TREANT,
  ): Unit {
    return Unit.create(
      owner,
      this.corrupted(owner) ? TreantSummons.CORRUPTED_TREANT : unitTypeId,
      x,
      y,
      face,
    );
  }

  public static addFelwood(owner: MapPlayer): void {
    this.FELWOOD_MAP.set(owner.id, (this.FELWOOD_MAP.get(owner.id) ?? 0) + 1);
    owner.addTechResearched(TreantSummons.RESEARCH, 1);
  }

  public static removeFelwood(owner: MapPlayer): void {
    const current = this.FELWOOD_MAP.get(owner.id) ?? 0;
    if (current > 0) {
      this.FELWOOD_MAP.set(owner.id, current - 1);
    }
    owner.decTechResearched(TreantSummons.RESEARCH, 1);
  }
}
