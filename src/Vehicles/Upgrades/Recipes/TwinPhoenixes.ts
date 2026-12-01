import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";

interface Bird {
  unit: Unit | undefined;
  egg: Effect | undefined;
  hatch: number;
  x: number;
  y: number;
}

interface Pair {
  birds: Bird[];
  timer: Timer;
}

export class TwinPhoenixes extends WeaponUpgradeRecipe {
  public readonly cooldown = 16;
  public readonly itemTypeId = FourCC("I0G8");
  public readonly merchantItemTypeId = FourCC("I0G9");
  public readonly recipe: number[] = [FourCC("I01E"), FourCC("I01E")];

  private readonly pairs = new Map<number, Pair>();
  private readonly phoenixUnitTypeId: number = FourCC("h00O");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const pair: Pair = { birds: [], timer: TimerUtils.newTimer() };
    this.pairs.set(itemId, pair);
    const hero = vehicle.unit;
    for (let i = 0; i < 2; i++) {
      const bird: Bird = {
        unit: undefined,
        egg: undefined,
        hatch: 0,
        x: hero.x + RandomNumberGenerator.random(-250, 250),
        y: hero.y + RandomNumberGenerator.random(-250, 250),
      };
      this.rise(owner, bird, hero.facing);
      pair.birds.push(bird);
    }

    pair.timer.start(0.5, true, () => {
      const hero = vehicle.unit;
      for (const bird of pair.birds) {
        const { unit } = bird;
        if (unit != null && unit.isAlive()) {
          const dx = unit.x - hero.x;
          const dy = unit.y - hero.y;
          if (dx * dx + dy * dy > 1000 * 1000) {
            unit.issueOrderAt(OrderId.Move, hero.x, hero.y);
          } else if (unit.currentOrder === 0 && dx * dx + dy * dy > 500 * 500) {
            unit.issueOrderAt(OrderId.Attack, hero.x, hero.y);
          }
          continue;
        }

        if (unit != null) {
          bird.unit = undefined;
          bird.x = unit.x;
          bird.y = unit.y;
          const egg = Effect.create(
            "units/human/phoenix/phoenix.mdl",
            bird.x,
            bird.y,
          );
          egg.scale = 0.75;
          egg.addSubAnimation(SUBANIM_TYPE_ALTERNATE_EX);
          egg.playAnimation(ANIM_TYPE_STAND);
          bird.egg = egg;
          bird.hatch = this.cooldown;
          hero.startAbilityCooldown(
            weaponDummyAbilityIds[weaponIndex],
            this.cooldown,
          );
          continue;
        }

        if (bird.egg == null) continue;
        bird.hatch -= 0.5;
        if (bird.hatch === 1) bird.egg.playAnimation(ANIM_TYPE_MORPH);
        if (bird.hatch <= 0) {
          bird.egg.setAlpha(0);
          bird.egg.setTimeScale(0);
          bird.egg.destroy();
          bird.egg = undefined;
          this.rise(owner, bird, hero.facing);
        }
      }
    });
  }

  public onDrop(
    vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const pair = this.pairs.get(itemId);
    this.pairs.delete(itemId);
    if (pair == null) return;
    TimerUtils.releaseTimer(pair.timer);
    for (const bird of pair.birds) {
      if (bird.unit != null && bird.unit.isAlive()) bird.unit.kill();
      // Fell since the last tick: its wait goes on the icon to last through the drop
      else if (bird.unit != null) {
        vehicle.unit.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
      }
      bird.egg?.destroy();
    }
  }

  private rise(owner: MapPlayer, bird: Bird, facing: number): void {
    const unit = Unit.create(
      owner,
      this.phoenixUnitTypeId,
      bird.x,
      bird.y,
      facing,
    );
    unit.setAnimation("birth");
    unit.queueAnimation("stand");
    bird.unit = unit;
  }
}
