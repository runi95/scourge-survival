import { Item, MapPlayer, Point, Trigger, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { isTarget } from "../../../Utility/Enemies";

interface Trap {
  unit: Unit;
  placedAt: number;
}

export class NetTrap extends WeaponUpgradeRecipe {
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I03R");
  public readonly merchantItemTypeId = FourCC("I03S");
  public readonly recipe: number[] = [FourCC("I05G"), FourCC("I003")];

  private readonly timers = new WeaponTimers();
  private readonly itemTraps = new Map<number, Trap[]>();
  private readonly itemElapsed = new Map<number, number>();
  private readonly trapUnitTypeId: number = FourCC("n00U");
  private readonly dummyUnitTypeId: number = FourCC("u000");
  private readonly netAbilityId: number = FourCC("A030");
  private netTrigger: Trigger;

  public onInitialize(): void {
    this.netTrigger = Trigger.create();
    this.netTrigger.registerAnyUnitEvent(EVENT_PLAYER_UNIT_DEATH);
    this.netTrigger.addAction(() => {
      const trap = Unit.fromEvent();
      if (trap.typeId !== this.trapUnitTypeId) return;

      this.throwNets(trap.owner, trap.x, trap.y);
    });
  }

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const traps = this.itemTraps.get(itemId) ?? [];
    this.itemTraps.set(itemId, traps);
    const place = () => {
      const elapsed = (this.itemElapsed.get(itemId) ?? 0) + this.cooldown;
      this.itemElapsed.set(itemId, elapsed);

      while (traps.length > 0 && elapsed - traps[0].placedAt >= 180) {
        const old = traps.shift();
        if (old.unit.isAlive()) old.unit.destroy();
      }

      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const { x, y } = vehicle.unit;
      traps.push({
        unit: Unit.create(owner, this.trapUnitTypeId, x, y),
        placedAt: elapsed,
      });
    };
    this.timers.start(itemId, this.cooldown, place);
    place();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    this.timers.release(itemId);

    const traps = this.itemTraps.get(itemId);
    this.itemTraps.delete(itemId);
    this.itemElapsed.delete(itemId);
    if (traps == null) return;

    for (const trap of traps) {
      if (trap.unit.isAlive()) trap.unit.destroy();
    }
  }

  private throwNets(owner: MapPlayer, x: number, y: number): void {
    const loc = Point.create(x, y);
    const grp = Group.fromRange(300, loc);
    grp.for((u) => {
      if (!isTarget(u, owner, { unseen: true })) return;

      const dummy = Unit.create(owner, this.dummyUnitTypeId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
      dummy.addAbility(this.netAbilityId);
      dummy.issueTargetOrder("ensnare", u);
    });
    grp.destroy();
    loc.destroy();
  }
}
