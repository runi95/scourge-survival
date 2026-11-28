import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";

interface Wolf {
  unit: Unit | undefined;
  // Fallen and turned into an ethereal wolf (o00E) for a while
  ethereal: boolean;
  // Seconds until a killed one is back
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
// later. Wolves more than 800 from the hero are sent back to it
export class TwinSpirits extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I09C");
  public readonly merchantItemTypeId = FourCC("I09D");
  public readonly recipe: number[] = [FourCC("I05I"), FourCC("I05I")];

  private readonly packs = new Map<number, Pack>();
  private readonly wolfUnitTypeId: number = FourCC("o00D");
  private readonly etherealUnitTypeId: number = FourCC("o00E");
  private readonly rebirthAbilityId: number = FourCC("A060");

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
          if (!wolf.ethereal) {
            wolf.ethereal = true;
            hero.startAbilityCooldown(
              weaponDummyAbilityIds[weaponIndex],
              this.cooldown,
            );
          }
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
    for (const wolf of pack.wolves) {
      const { unit } = wolf;
      if (unit == null) continue;
      // Killed, or turned ethereal, since the last tick: its 10 s on the
      // icon, as the tick would have put it, to be kept through the drop
      const fell = !unit.isAlive() || unit.typeId == this.etherealUnitTypeId;
      if (fell && !wolf.ethereal) {
        vehicle.unit.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
      }
      if (!unit.isAlive()) continue;
      // (a Spirit Wolf killed would turn ethereal and stay behind)
      unit.removeAbility(this.rebirthAbilityId);
      unit.kill();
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
