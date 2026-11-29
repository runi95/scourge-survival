import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";

const MULT = Math.PI / 180;

interface Ancient {
  unit: Unit | undefined;
  // Seconds until a fallen one is back
  back: number;
}

// An uprooted Ancient of Wind (e000) that stays until it is killed and is
// back 60 s later. It is called back when more than 1000 from the hero
export class AncientOfWind extends WeaponUpgradeRecipe {
  public readonly cooldown = 60;
  public readonly itemTypeId = FourCC("I04G");
  public readonly merchantItemTypeId = FourCC("I04H");
  public readonly recipe: number[] = [FourCC("I0FC"), FourCC("I00X")];

  private readonly timers = new Map<number, Timer>();
  private readonly ancients = new Map<number, Ancient>();
  private readonly ancientUnitTypeId: number = FourCC("e000");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const hero = vehicle.unit;
    const ancient: Ancient = { unit: undefined, back: 0 };
    this.ancients.set(itemId, ancient);

    const leash = () => {
      const { unit } = ancient;
      if (unit == null || !unit.isAlive()) {
        if (unit != null) {
          ancient.unit = undefined;
          ancient.back = this.cooldown;
          hero.startAbilityCooldown(
            weaponDummyAbilityIds[weaponIndex],
            this.cooldown,
          );
          // (counted down from the next tick: back as the icon's cooldown ends)
          return;
        }
        ancient.back -= 0.5;
        if (ancient.back <= 0) ancient.unit = this.summon(owner, hero);
        return;
      }

      const dx = unit.x - hero.x;
      const dy = unit.y - hero.y;
      if (dx * dx + dy * dy > 1000 * 1000) {
        unit.issueOrderAt("move", hero.x, hero.y);
      } else if (unit.currentOrder === 0 && dx * dx + dy * dy > 300 * 300) {
        unit.issueOrderAt("attack", hero.x, hero.y);
      }
    };
    leash();
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(0.5, true, leash);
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
    // A living ancient goes with the item and is back as soon as it is picked
    // up again (its icon shows no cooldown while it lives)
    const ancient = this.ancients.get(itemId);
    this.ancients.delete(itemId);
    if (ancient?.unit == null) return;
    if (ancient.unit.isAlive()) {
      ancient.unit.kill();
    } else {
      // Fallen since the last tick: its 60 s on the icon, as the tick would
      // have put it, to be kept through the drop
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
    }
  }

  private summon(owner: MapPlayer, hero: Unit): Unit {
    const radians = RandomNumberGenerator.random(0, 359) * MULT;
    const x = hero.x + 300 * Math.cos(radians);
    const y = hero.y + 300 * Math.sin(radians);
    Effect.create(
      "Abilities/Spells/NightElf/EntanglingRoots/EntanglingRootsTarget.mdl",
      x,
      y,
    ).destroy();
    const unit = Unit.create(owner, this.ancientUnitTypeId, x, y, hero.facing);
    // The model's uprooted animations (walk, attack)
    unit.addAnimationProps("alternate", true);
    return unit;
  }
}
