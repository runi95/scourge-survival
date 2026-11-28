import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { AreaBurn } from "../../../Utility/AreaBurn";

const MULT = Math.PI / 180;

interface Spawn {
  unit: Unit | undefined;
  // Seconds until a fallen one crashes back down
  back: number;
  // Its stone while it falls, and the seconds until it lands
  stone: Effect | undefined;
  falling: number;
  x: number;
  y: number;
}

interface Brood {
  spawns: Spawn[];
  timer: Timer;
}

// 3 Hellspawn (n026: the Inferno's Infernal n024 at 0.65 scale, 800 life,
// 29 - 40 chaos every 1 s) for as long as the item is held, a fallen one back
// 15 s later. Each comes down as the Inferno's falling stone (InfernalBirth
// art) 200 from the hero, a third of the way round from the others, and rises
// out of it 1 s later. Like the Quilbeasts, one more than 600 from the hero is
// sent back to it and an idle one more than 300 away attack-moves to it. Each
// burns enemy units within 200 for 30 a second (an AreaBurn, so the three
// burns add up; its Permanent Immolation, A06G, only shows the fire)
export class Hellspawn extends WeaponUpgradeRecipe {
  public readonly cooldown = 15;
  public readonly itemTypeId = FourCC("I0FG");
  public readonly merchantItemTypeId = FourCC("I0FH");
  public readonly recipe: number[] = [FourCC("I01Y"), FourCC("I06U")];

  private readonly broods = new Map<number, Brood>();
  private readonly spawnUnitId: number = FourCC("n026");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const brood: Brood = { spawns: [], timer: TimerUtils.newTimer() };
    this.broods.set(itemId, brood);
    for (let i = 0; i < 3; i++) {
      brood.spawns.push({
        unit: undefined,
        back: 0,
        stone: undefined,
        falling: 0,
        x: 0,
        y: 0,
      });
    }

    const tick = () => {
      const hero = vehicle.unit;
      brood.spawns.forEach((spawn, i) => {
        const { unit } = spawn;
        if (unit == null || !unit.isAlive()) {
          if (unit != null) {
            spawn.unit = undefined;
            spawn.back = this.cooldown;
            hero.startAbilityCooldown(
              weaponDummyAbilityIds[weaponIndex],
              this.cooldown,
            );
            // (counted down from the next tick: it falls as the icon's
            // cooldown ends)
            return;
          }
          if (spawn.stone != null) {
            spawn.falling -= 0.5;
            if (spawn.falling <= 0) this.land(owner, spawn, hero.facing);
            return;
          }
          spawn.back -= 0.5;
          if (spawn.back <= 0) this.fall(hero, spawn, i);
          return;
        }

        const dx = unit.x - hero.x;
        const dy = unit.y - hero.y;
        if (dx * dx + dy * dy > 360000) {
          unit.issueOrderAt("move", hero.x, hero.y);
        } else if (unit.currentOrder === 0 && dx * dx + dy * dy > 90000) {
          unit.issueOrderAt("attack", hero.x, hero.y);
        }
      });
    };
    tick();
    brood.timer.start(0.5, true, tick);
  }

  public onDrop(
    vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const brood = this.broods.get(itemId);
    this.broods.delete(itemId);
    if (brood == null) return;
    TimerUtils.releaseTimer(brood.timer);
    for (const spawn of brood.spawns) {
      const { unit } = spawn;
      if (unit != null && unit.isAlive()) unit.kill();
      // Fallen since the last tick: its 15 s on the icon, as the tick would
      // have put it, to be kept through the drop
      else if (unit != null) {
        vehicle.unit.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
      }
      spawn.stone?.destroy();
    }
  }

  private fall(hero: Unit, spawn: Spawn, i: number) {
    const radians = (hero.facing + 120 * i) * MULT;
    spawn.x = hero.x + 200 * Math.cos(radians);
    spawn.y = hero.y + 200 * Math.sin(radians);
    spawn.stone = Effect.create(
      "Units/Demon/Infernal/InfernalBirth.mdl",
      spawn.x,
      spawn.y,
    );
    spawn.falling = 1;
  }

  private land(owner: MapPlayer, spawn: Spawn, facing: number) {
    spawn.stone.destroy();
    spawn.stone = undefined;
    const unit = Unit.create(owner, this.spawnUnitId, spawn.x, spawn.y, facing);
    unit.setAnimation("birth");
    unit.queueAnimation("stand");
    spawn.unit = unit;
    AreaBurn.start({
      source: unit,
      around: unit,
      rings: [{ radius: 200, damage: 30 }],
      every: 1,
      air: true,
      ground: true,
    });
  }
}
