import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";

interface Beast {
  unit: Unit | undefined;
  // Seconds until a fallen one is back
  back: number;
  // Where it stood half a second ago, and for how long it has stood there
  x: number;
  y: number;
  still: number;
}

interface Pack {
  beasts: Beast[];
  timer: Timer;
}

export class Quilbeasts extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I09E");
  public readonly merchantItemTypeId = FourCC("I09F");
  public readonly recipe: number[] = [FourCC("I05I"), FourCC("I05H")];

  private readonly packs = new Map<number, Pack>();
  private readonly beastUnitId: number = FourCC("n025");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const pack: Pack = { beasts: [], timer: TimerUtils.newTimer() };
    this.packs.set(itemId, pack);
    for (let i = 0; i < 2; i++) {
      pack.beasts.push({ unit: undefined, back: 0, x: 0, y: 0, still: 0 });
    }

    const tick = () => {
      const hero = vehicle.unit;
      pack.beasts.forEach((beast, i) => {
        const { unit } = beast;
        if (unit == null || !unit.isAlive()) {
          if (unit != null) {
            beast.unit = undefined;
            beast.back = this.cooldown;
            hero.startAbilityCooldown(
              weaponDummyAbilityIds[weaponIndex],
              this.cooldown,
            );
            // (counted down from the next tick: back as the icon's cooldown
            // ends)
            return;
          }
          beast.back -= 0.5;
          if (beast.back <= 0) this.summon(hero, owner, beast, i);
          return;
        }

        const dx = unit.x - hero.x;
        const dy = unit.y - hero.y;
        if (dx * dx + dy * dy > 360000) {
          unit.issueOrderAt("move", hero.x, hero.y);
        } else if (unit.currentOrder == 0 && dx * dx + dy * dy > 90000) {
          unit.issueOrderAt("attack", hero.x, hero.y);
        }

        if (unit.x == beast.x && unit.y == beast.y) {
          beast.still += 0.5;
        } else {
          beast.x = unit.x;
          beast.y = unit.y;
          beast.still = 0;
        }
        unit.setAttackCooldown(
          beast.still >= 2 ? 0.25 : beast.still >= 1 ? 0.5 : 1,
          0,
        );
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
    for (const { unit } of pack.beasts) {
      if (unit != null && unit.isAlive()) unit.kill();
      // Fallen since the last tick: its 10 s on the icon, as the tick would
      // have put it, to be kept through the drop
      else if (unit != null) {
        vehicle.unit.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
      }
    }
  }

  private summon(hero: Unit, owner: MapPlayer, beast: Beast, i: number) {
    const x = hero.x + (i == 0 ? -150 : 150);
    const { y } = hero;
    Effect.create(
      "Abilities/Spells/Orc/FeralSpirit/feralspirittarget.mdl",
      x,
      y,
    ).destroy();
    beast.unit = Unit.create(owner, this.beastUnitId, x, y, hero.facing);
    beast.x = x;
    beast.y = y;
    beast.still = 0;
  }
}
