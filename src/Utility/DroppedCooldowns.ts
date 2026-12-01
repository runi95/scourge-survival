import { Item } from "w3ts";

interface Dropped {
  typeId: number;
  left: number;
}

// By item handle id, which survives a drop and pickup; the type check covers
// a destroyed item's id going to a new item
export class DroppedCooldowns {
  private static readonly stores: DroppedCooldowns[] = [];

  private readonly dropped = new Map<number, Dropped>();

  constructor() {
    DroppedCooldowns.stores.push(this);
  }

  public keep(item: Item, left: number): void {
    if (left <= 0) {
      this.dropped.delete(item.id);
      return;
    }
    this.dropped.set(item.id, { typeId: item.typeId, left });
  }

  public take(item: Item): number {
    const dropped = this.dropped.get(item.id);
    if (dropped == null) return 0;
    this.dropped.delete(item.id);
    return dropped.typeId === item.typeId ? dropped.left : 0;
  }

  public static forget(itemId: number): void {
    for (const store of DroppedCooldowns.stores) store.dropped.delete(itemId);
  }
}
