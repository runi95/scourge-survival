import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";

interface Tauren {
  unit: Unit | undefined;
  // Seconds until a fallen one is back
  back: number;
}

interface Herd {
  taurens: Tauren[];
  timer: Timer;
}

// Pocket Factory + Shockwave: 2 Tauren (o00B) for as long as the item is held,
// as Twin Spirits keeps its wolves. Each comes with Feral Spirit's art 150 to
// the hero's left or right; one that falls is back there 15 s later (the
// item's cooldown shows the wait). Tauren more than 800 from the hero are sent
// back to it
export class TaurenTotem extends WeaponUpgradeRecipe {
  public readonly cooldown = 15;
  public readonly itemTypeId = FourCC("I07I");
  public readonly merchantItemTypeId = FourCC("I07J");
  public readonly recipe: number[] = [FourCC("I00O"), FourCC("I002")];

  private readonly herds = new Map<number, Herd>();
  private readonly unitTypeId: number = FourCC("o00B");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const herd: Herd = { taurens: [], timer: TimerUtils.newTimer() };
    this.herds.set(itemId, herd);
    for (let i = 0; i < 2; i++) {
      herd.taurens.push({ unit: undefined, back: 0 });
    }

    const tick = () => {
      const hero = vehicle.unit;
      herd.taurens.forEach((tauren, i) => {
        const { unit } = tauren;
        if (unit == null || !unit.isAlive()) {
          if (unit != null) {
            tauren.unit = undefined;
            tauren.back = this.cooldown;
            hero.startAbilityCooldown(
              weaponDummyAbilityIds[weaponIndex],
              this.cooldown,
            );
            // (counted down from the next tick: back as the icon's cooldown
            // ends)
            return;
          }
          tauren.back -= 0.5;
          if (tauren.back <= 0) this.summon(hero, owner, tauren, i);
          return;
        }

        const dx = unit.x - hero.x;
        const dy = unit.y - hero.y;
        if (dx * dx + dy * dy > 640000) {
          unit.issueOrderAt("attack", hero.x, hero.y);
        }
      });
    };
    tick();
    herd.timer.start(0.5, true, tick);
  }

  public onDrop(
    vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const herd = this.herds.get(itemId);
    this.herds.delete(itemId);
    if (herd == null) return;
    TimerUtils.releaseTimer(herd.timer);
    for (const { unit } of herd.taurens) {
      if (unit == null) continue;
      if (unit.isAlive()) {
        unit.kill();
        continue;
      }
      // Fallen since the last tick: its 15 s on the icon, as the tick would
      // have put it, to be kept through the drop
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
    }
  }

  private summon(hero: Unit, owner: MapPlayer, tauren: Tauren, i: number) {
    const x = hero.x + (i == 0 ? -150 : 150);
    const { y } = hero;
    Effect.create(
      "Abilities/Spells/Orc/FeralSpirit/feralspirittarget.mdl",
      x,
      y,
    ).destroy();
    tauren.unit = Unit.create(owner, this.unitTypeId, x, y, hero.facing);
  }
}
