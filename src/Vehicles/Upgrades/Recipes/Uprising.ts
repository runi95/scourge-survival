import { Effect, Item, MapPlayer, Timer, Trigger, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";

const MULT = Math.PI / 180;

interface Grave {
  item: Item;
  owner: MapPlayer;
  skeletons: Unit[];
  timer: Timer;
}

// The item's charges are its stacks, 1 to start with. Every enemy killed by
// one of the player's units adds a stack, up to 4. Every 5 seconds as many
// Skeleton Warriors (u02T: 300 life, 20 s) as there are stacks rise around
// the hero, and the stacks go back to 1
export class Uprising extends WeaponUpgradeRecipe {
  public readonly cooldown = 6;
  public readonly itemTypeId = FourCC("I0A4");
  public readonly merchantItemTypeId = FourCC("I0A5");
  public readonly recipe: number[] = [FourCC("I05K"), FourCC("I00O")];

  private readonly graves = new Map<number, Grave>();
  private readonly skeletonUnitTypeId: number = FourCC("u02T");

  public onInitialize(): void {
    const trig = Trigger.create();
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_DEATH);
    trig.addAction(() => {
      const killer = GetKillingUnit();
      if (killer == null) return;
      const killerOwner = GetPlayerId(GetOwningPlayer(killer));
      const dying = GetTriggerUnit();
      this.graves.forEach((grave) => {
        if (grave.owner.id !== killerOwner) return;
        if (!IsUnitEnemy(dying, grave.owner.handle)) return;
        if (grave.item.charges < 4) grave.item.charges += 1;
      });
    });
  }

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    item.charges = 1;
    const grave: Grave = {
      item,
      owner,
      skeletons: [],
      timer: TimerUtils.newTimer(),
    };
    this.graves.set(itemId, grave);

    const rise = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const count = Math.max(1, item.charges);
      item.charges = 1;
      grave.skeletons = grave.skeletons.filter((s) => s.isAlive());
      const start = RandomNumberGenerator.random(0, 359);
      for (let i = 0; i < count; i++) {
        const radians = (start + (360 * i) / count) * MULT;
        const x = hero.x + 150 * Math.cos(radians);
        const y = hero.y + 150 * Math.sin(radians);
        Effect.create(
          "Abilities/Spells/Undead/RaiseSkeletonWarrior/RaiseSkeleton.mdl",
          x,
          y,
        ).destroy();
        const skeleton = Unit.create(
          owner,
          this.skeletonUnitTypeId,
          x,
          y,
          radians / MULT,
        );
        skeleton.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 20);
        skeleton.setAnimation("birth");
        skeleton.queueAnimation("stand");
        grave.skeletons.push(skeleton);
      }
    };
    grave.timer.start(this.cooldown, true, rise);
    rise();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const grave = this.graves.get(itemId);
    this.graves.delete(itemId);
    if (grave == null) return;
    TimerUtils.releaseTimer(grave.timer);
    for (const skeleton of grave.skeletons) {
      if (skeleton.isAlive()) skeleton.kill();
    }
  }
}
