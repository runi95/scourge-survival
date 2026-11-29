import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";

interface Wolf {
  unit: Unit | undefined;
  // Fallen and turned into an ethereal wolf (o00E) for a while
  ethereal: boolean;
  // Seconds until it is back: a killed one by the hero, an ethereal one as a
  // Spirit Wolf
  back: number;
}

interface Pack {
  wolves: Wolf[];
  timer: Timer;
}

// 2 Spirit Wolves (o00D) for as long as the item is held. A wolf that falls
// doesn't die (A060, Phoenix): it turns into an ethereal wolf (o00E: no
// attack, the player can move it) and 10 seconds later back into a Spirit
// Wolf. An ethereal wolf that is killed is back by the hero 10 seconds
// later. Wolves more than 800 from the hero are sent back to it. The icon's
// cooldown is a killed wolf's wait; an ethereal one's goes on it at a drop
export class TwinSpirits extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I09C");
  public readonly merchantItemTypeId = FourCC("I09D");
  public readonly recipe: number[] = [FourCC("I05I"), FourCC("I05I")];

  private readonly packs = new Map<number, Pack>();
  private readonly wolfUnitTypeId: number = FourCC("o00D");
  private readonly etherealUnitTypeId: number = FourCC("o00E");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const pack: Pack = { wolves: [], timer: TimerUtils.newTimer() };
    this.packs.set(itemId, pack);
    for (let i = 0; i < 2; i++) {
      pack.wolves.push({ unit: undefined, ethereal: false, back: 0 });
    }

    const tick = () => {
      const hero = vehicle.unit;
      pack.wolves.forEach((wolf, i) => {
        const { unit } = wolf;
        if (unit == null || !unit.isAlive()) {
          if (unit != null) {
            wolf.unit = undefined;
            wolf.back = this.cooldown;
            hero.startAbilityCooldown(
              weaponDummyAbilityIds[weaponIndex],
              this.cooldown,
            );
            // (counted down from the next tick: back as the icon's cooldown
            // ends)
            return;
          }
          wolf.back -= 0.5;
          if (wolf.back <= 0) this.summon(hero, owner, wolf, i);
          return;
        }

        if (unit.typeId == this.etherealUnitTypeId) {
          // Not on the icon: it hasn't died. Counted for a drop (A060's 10 s)
          if (!wolf.ethereal) {
            wolf.ethereal = true;
            wolf.back = 10;
          } else wolf.back -= 0.5;
          return;
        }
        wolf.ethereal = false;

        const dx = unit.x - hero.x;
        const dy = unit.y - hero.y;
        if (dx * dx + dy * dy > 640000) {
          unit.issueOrderAt("attack", hero.x, hero.y);
        }
      });
    };
    tick();
    pack.timer.start(0.5, true, tick);
  }

  public onDrop(
    vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const pack = this.packs.get(itemId);
    this.packs.delete(itemId);
    if (pack == null) return;
    TimerUtils.releaseTimer(pack.timer);
    // The longest wait for a wolf, put on the icon to be kept through the drop
    let wait = 0;
    for (const wolf of pack.wolves) {
      const { unit } = wolf;
      if (unit == null) continue;
      // Killed since the last tick: its 10 s, as the tick would have put it
      if (!unit.isAlive()) {
        wait = this.cooldown;
        continue;
      }
      // Ethereal: what is left until it would be back, so a drop and pickup
      // can't bring it back sooner (10 s if it turned since the last tick)
      if (unit.typeId == this.etherealUnitTypeId) {
        wait = Math.max(wait, wolf.ethereal ? wolf.back : 10);
      }
      // Removed, not killed: a Spirit Wolf killed turns ethereal (A060), and
      // in game one killed with A060 taken away first stays at 1 HP, undying
      Effect.create(
        "Abilities/Spells/Orc/FeralSpirit/feralspirittarget.mdl",
        unit.x,
        unit.y,
      ).destroy();
      unit.destroy();
    }
    const abilityId = weaponDummyAbilityIds[weaponIndex];
    if (wait > vehicle.unit.getAbilityCooldownRemaining(abilityId)) {
      vehicle.unit.startAbilityCooldown(abilityId, wait);
    }
  }

  private summon(hero: Unit, owner: MapPlayer, wolf: Wolf, i: number) {
    const x = hero.x + (i == 0 ? -150 : 150);
    const { y } = hero;
    Effect.create(
      "Abilities/Spells/Orc/FeralSpirit/feralspirittarget.mdl",
      x,
      y,
    ).destroy();
    wolf.unit = Unit.create(owner, this.wolfUnitTypeId, x, y, hero.facing);
    wolf.ethereal = false;
  }
}
