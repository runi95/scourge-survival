import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";

// Summons a Ranger (e00A: 600 life, searing arrows of 130 - 150 every second,
// range 700) by the hero, and again 10 seconds after it falls. It keeps
// within 400 of the hero
export class Ranger extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I0F0");
  public readonly merchantItemTypeId = FourCC("I0F1");
  public readonly recipe: number[] = [FourCC("I04P"), FourCC("I05N")];

  private readonly timers = new Map<number, Timer>();
  private readonly rangers = new Map<number, Unit>();
  private readonly rangerUnitTypeId: number = FourCC("e00A");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const summon = () => {
      const { x, y } = vehicle.unit;
      Effect.create(
        "Abilities/Spells/NightElf/EntanglingRoots/EntanglingRootsTarget.mdl",
        x + 150,
        y,
      ).destroy();
      const ranger = Unit.create(owner, this.rangerUnitTypeId, x + 150, y);
      this.rangers.set(itemId, ranger);
    };

    let fallen = 0;
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(1, true, () => {
      const ranger = this.rangers.get(itemId);
      const hero = vehicle.unit;
      if (ranger != null && ranger.isAlive()) {
        const dx = hero.x - ranger.x;
        const dy = hero.y - ranger.y;
        if (dx * dx + dy * dy > 400 * 400) {
          ranger.issueOrderAt(OrderId.Attack, hero.x, hero.y);
        }
        return;
      }

      fallen++;
      if (fallen === 1) {
        // (seen to have fallen: nothing left for onDrop to do with it)
        this.rangers.delete(itemId);
        hero.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
      }
      // (fallen is 1 at the tick that saw it fall: a cooldown after that)
      if (fallen <= this.cooldown) return;
      fallen = 0;
      summon();
    });
    summon();
  }

  public onDrop(
    vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t = this.timers.get(itemId);
    this.timers.delete(itemId);
    TimerUtils.releaseTimer(t);

    const ranger = this.rangers.get(itemId);
    this.rangers.delete(itemId);
    if (ranger == null) return;
    if (ranger.isAlive()) {
      ranger.kill();
    } else {
      // Fallen since the last tick: its 10 s on the icon, as the tick would
      // have put it, to be kept through the drop
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
    }
  }
}
