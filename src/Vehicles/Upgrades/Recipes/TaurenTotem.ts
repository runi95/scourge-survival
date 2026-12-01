import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";

interface Tauren {
  unit: Unit | undefined;
  back: number;
}

interface Herd {
  taurens: Tauren[];
  timer: Timer;
}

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
            // Counted from the next tick, so it ends with the icon's cooldown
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
      // Fell since the last tick: its wait goes on the icon to last through the drop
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
