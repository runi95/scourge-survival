import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";

interface Wolf {
  unit: Unit | undefined;
  ethereal: boolean;
  // Seconds until back, killed or ethereal
  back: number;
}

interface Pack {
  wolves: Wolf[];
  timer: Timer;
}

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
            // Counted from the next tick, so it ends with the icon's cooldown
            return;
          }
          wolf.back -= 0.5;
          if (wolf.back <= 0) this.summon(hero, owner, wolf, i);
          return;
        }

        if (unit.typeId == this.etherealUnitTypeId) {
          // Not on the icon (it hasn't died), but counted for a drop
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
    let wait = 0;
    for (const wolf of pack.wolves) {
      const { unit } = wolf;
      if (unit == null) continue;
      // Killed since the last tick
      if (!unit.isAlive()) {
        wait = this.cooldown;
        continue;
      }
      // So a drop and pickup can't bring it back sooner
      if (unit.typeId == this.etherealUnitTypeId) {
        wait = Math.max(wait, wolf.ethereal ? wolf.back : 10);
      }
      // Removed: a killed one turns ethereal (A060), and in game one killed
      // with A060 taken away first stays at 1 HP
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
