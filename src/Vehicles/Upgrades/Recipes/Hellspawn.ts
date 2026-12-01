import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { AreaBurn } from "../../../Utility/AreaBurn";

const MULT = Math.PI / 180;

interface Spawn {
  unit: Unit | undefined;
  // back and falling are countdowns in seconds
  back: number;
  stone: Effect | undefined;
  falling: number;
  x: number;
  y: number;
}

interface Brood {
  spawns: Spawn[];
  timer: Timer;
}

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
            // Counted from the next tick, so it ends with the icon's cooldown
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
      // Fell since the last tick: its wait goes on the icon to last through the drop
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
    // Native immolation never stacks; n026's A06G only shows the fire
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
