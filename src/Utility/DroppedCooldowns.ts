import { Item } from "w3ts";

interface Dropped {
  typeId: number;
  left: number;
}

// What was left of weapon items' cooldowns when they were dropped, kept as it
// was (it does not run on the ground) until the item is picked up again. By
// item handle id, which an item keeps through a drop and a pickup (and its
// type, in case a destroyed item's id goes to a new one)
export class DroppedCooldowns {
  // Every store, so that a destroyed item can be forgotten in all of them
  private static readonly stores: DroppedCooldowns[] = [];

  private readonly dropped = new Map<number, Dropped>();

  constructor() {
    DroppedCooldowns.stores.push(this);
  }

  // The item was dropped with this many seconds of its cooldown left
  public keep(item: Item, left: number): void {
    if (left <= 0) {
      this.dropped.delete(item.id);
      return;
    }
    this.dropped.set(item.id, { typeId: item.typeId, left });
  }

  // The seconds of its cooldown left as the item is picked up again: 0 when
  // it was not dropped on cooldown
  public take(item: Item): number {
    const dropped = this.dropped.get(item.id);
    if (dropped == null) return 0;
    this.dropped.delete(item.id);
    return dropped.typeId === item.typeId ? dropped.left : 0;
  }

  // The item is gone (destroyed, sold, used up in a recipe)
  public static forget(itemId: number): void {
    for (const store of DroppedCooldowns.stores) store.dropped.delete(itemId);
  }
}
