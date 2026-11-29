import { MapPlayer, Unit } from "w3ts";

export class SkeletonWarriors {
  public static readonly WARRIOR: number = FourCC("u01A");
  public static readonly GREATER_WARRIOR: number = FourCC("u032");
  public static readonly RESEARCH: number = FourCC("R00E");
  public static readonly GRAVEYARD_MAP = new Map<number, number>();

  public static create(
    owner: MapPlayer,
    x: number,
    y: number,
    face?: number,
  ): Unit {
    return Unit.create(
      owner,
      (this.GRAVEYARD_MAP.get(owner.id) ?? 0) > 0
        ? SkeletonWarriors.GREATER_WARRIOR
        : SkeletonWarriors.WARRIOR,
      x,
      y,
      face,
    );
  }

  public static addGraveyard(owner: MapPlayer): void {
    this.GRAVEYARD_MAP.set(
      owner.id,
      (this.GRAVEYARD_MAP.get(owner.id) ?? 0) + 1,
    );
    owner.addTechResearched(SkeletonWarriors.RESEARCH, 1);
  }

  public static removeGraveyard(owner: MapPlayer): void {
    const current = this.GRAVEYARD_MAP.get(owner.id) ?? 0;
    if (current > 0) {
      this.GRAVEYARD_MAP.set(owner.id, current - 1);
    }
    owner.decTechResearched(SkeletonWarriors.RESEARCH, 1);
  }
}
