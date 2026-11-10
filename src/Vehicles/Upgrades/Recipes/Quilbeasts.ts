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

// 2 Quilbeasts (n025: 22 - 32 piercing, 550 range, 500 life) for as long as
// the item is held, a fallen one back 10 s later. Like the burrow, a
// Quilbeast throws faster the longer it holds its ground: a quill every 1 s,
// every 0.5 s once it has stood still for 1 s and every 0.25 s after 2 s,
// back to 1 s as soon as it moves. Quilbeasts more than 600 from the hero are
// sent back to it
export class Quilbeasts extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I09E");
  public readonly merchantItemTypeId = FourCC("I09F");
  public readonly recipe: number[] = [FourCC("I05I"), FourCC("I02L")];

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
            beast.back = 10;
            hero.startAbilityCooldown(
              weaponDummyAbilityIds[weaponIndex],
              this.cooldown,
            );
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
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const pack = this.packs.get(itemId);
    this.packs.delete(itemId);
    if (pack == null) return;
    TimerUtils.releaseTimer(pack.timer);
    for (const beast of pack.beasts) {
      if (beast.unit != null && beast.unit.isAlive()) beast.unit.kill();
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
