import { Effect, Item, MapPlayer, Trigger, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { SkeletonWarriors } from "../../../Utility/SkeletonWarriors";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { enemiesInRange } from "../../../Utility/Enemies";

const MULT = Math.PI / 180;

export class CorpseMine extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I0A8");
  public readonly merchantItemTypeId = FourCC("I0A9");
  public readonly recipe: number[] = [];

  private readonly timers = new WeaponTimers();
  private readonly mineUnitTypeId: number = FourCC("n01D");

  public onInitialize(): void {
    const trig = Trigger.create();
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_DEATH);
    trig.addAction(() => {
      const mine = Unit.fromEvent();
      if (mine.typeId !== this.mineUnitTypeId) return;
      const owner = mine.owner;

      const enemies = enemiesInRange(owner, mine.x, mine.y, 300, {
        ground: true,
        unseen: true,
      });

      if (enemies.length === 0) return;

      const hx = mine.x;
      const hy = mine.y;
      for (let i = 0; i < 2; i++) {
        const radians = RandomNumberGenerator.random(0, 359) * MULT;
        const sx = hx + 80 * Math.cos(radians);
        const sy = hy + 80 * Math.sin(radians);
        Effect.create(
          "Abilities/Spells/Undead/RaiseSkeletonWarrior/RaiseSkeleton.mdl",
          sx,
          sy,
        ).destroy();
        const summoned = SkeletonWarriors.create(owner, sx, sy);
        summoned.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 12);
        summoned.setAnimation("birth");
        summoned.queueAnimation("stand");
      }
    });
  }

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const tick = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const mine = Unit.create(
        owner,
        this.mineUnitTypeId,
        vehicle.unit.x,
        vehicle.unit.y,
      );
      mine.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 180);
    };

    this.timers.start(itemId, this.cooldown, tick);
    tick();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    this.timers.release(itemId);
  }
}
