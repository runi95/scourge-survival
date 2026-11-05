import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";

interface Storm {
  effect: Effect | undefined;
  // Seconds of it left
  left: number;
  timer: Timer;
}

// Every 10 seconds a bladestorm for 6 s: 100 more move speed, and every 0.75
// seconds a fan of knives (A048: 105 within 400)
export class Bladestorm extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I0CC");
  public readonly merchantItemTypeId = FourCC("I0CD");
  public readonly recipe: number[] = [FourCC("I00X"), FourCC("I05R")];

  private readonly storms = new Map<number, Storm>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly fanAbilityId: number = FourCC("A048");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const storm: Storm = {
      effect: undefined,
      left: 0,
      timer: TimerUtils.newTimer(),
    };
    this.storms.set(itemId, storm);

    let since = this.cooldown;
    storm.timer.start(0.75, true, () => {
      const hero = vehicle.unit;
      since += 0.75;
      if (since >= this.cooldown) {
        since = 0;
        hero.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
        this.whirl(hero, storm);
      }
      if (storm.left <= 0) return;
      storm.left -= 0.75;
      this.fan(hero, owner);
      if (storm.left <= 0) this.calm(hero, storm);
    });
  }

  public onDrop(
    vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const storm = this.storms.get(itemId);
    this.storms.delete(itemId);
    if (storm == null) return;
    TimerUtils.releaseTimer(storm.timer);
    if (storm.left > 0) this.calm(vehicle.unit, storm);
  }

  private whirl(hero: Unit, storm: Storm) {
    storm.left = 6;
    hero.moveSpeed += 100;
    storm.effect = Effect.createAttachment(
      "Abilities/Spells/NightElf/Cyclone/CycloneTarget.mdl",
      hero,
      "origin",
    );
  }

  private calm(hero: Unit, storm: Storm) {
    storm.left = 0;
    hero.moveSpeed -= 100;
    if (storm.effect != null) storm.effect.destroy();
    storm.effect = undefined;
  }

  private fan(hero: Unit, owner: MapPlayer) {
    const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
    dummy.addAbility(this.fanAbilityId);
    dummy.issueImmediateOrder("fanofknives");
  }
}
