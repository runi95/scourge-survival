import { Effect, Item, MapPlayer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../Vehicle";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../Utility/Globals";
import { SkeletonWarriors } from "../../../Utility/SkeletonWarriors";
import { Group } from "../../../Utility/Group";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { isTarget } from "../../../Utility/Enemies";

const MULT = Math.PI / 180;

export class DeathPact extends WeaponUpgradeRecipe {
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I0BE");
  public readonly merchantItemTypeId = FourCC("I0BF");
  public readonly recipe: number[] = [];

  private readonly timers = new WeaponTimers();
  private readonly itemSkeletons = new Map<
    number,
    { unit: Unit; age: number }[]
  >();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly crippleAbilityId: number = FourCC("A03P");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const skeletons: { unit: Unit; age: number }[] = [];
    this.itemSkeletons.set(itemId, skeletons);

    const raise = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const { x, y } = vehicle.unit;
      const radians = RandomNumberGenerator.random(0, 359) * MULT;
      const sx = x + 150 * Math.cos(radians);
      const sy = y + 150 * Math.sin(radians);
      Effect.create(
        "Abilities/Spells/Undead/RaiseSkeletonWarrior/RaiseSkeleton.mdl",
        sx,
        sy,
      ).destroy();
      const skeleton = SkeletonWarriors.create(owner, sx, sy);
      skeleton.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 20);
      skeleton.setAnimation("birth");
      skeleton.queueAnimation("stand");
      skeletons.push({ unit: skeleton, age: 0 });
    };
    raise();

    let elapsed = 0;
    this.timers.start(itemId, 0.25, () => {
      elapsed += 0.25;
      if (elapsed >= this.cooldown) {
        elapsed = 0;
        raise();
      }

      for (let i = skeletons.length - 1; i >= 0; i--) {
        const skeleton = skeletons[i];
        skeleton.age += 0.25;
        if (!skeleton.unit.isAlive()) {
          skeletons.splice(i, 1);
        } else if (skeleton.age >= 19.75) {
          skeletons.splice(i, 1);
          this.sacrifice(vehicle.unit, owner, skeleton.unit);
        }
      }
    });
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    this.timers.release(itemId);

    const skeletons = this.itemSkeletons.get(itemId);
    this.itemSkeletons.delete(itemId);
    if (skeletons == null) return;
    for (const skeleton of skeletons) {
      if (skeleton.unit.isAlive()) skeleton.unit.kill();
    }
  }
  private sacrifice(hero: Unit, owner: MapPlayer, skeleton: Unit): void {
    const { x, y } = skeleton;
    const life = skeleton.life;
    Effect.createAttachment(
      "Abilities/Spells/Undead/DeathPact/DeathPactTarget.mdl",
      skeleton,
      "origin",
    ).destroy();
    Effect.createAttachment(
      "Abilities/Spells/Undead/DeathPact/DeathPactCaster.mdl",
      hero,
      "origin",
    ).destroy();
    Effect.create(
      "Objects/Spawnmodels/Undead/UndeadLargeDeathExplode/UndeadLargeDeathExplode.mdl",
      x,
      y,
    ).destroy();
    hero.life = hero.life + life / 2;

    const grp = Group.fromRange(250, skeleton.point);
    grp.for((u) => {
      if (!isTarget(u, owner, { unseen: true })) return;

      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.addAbility(this.crippleAbilityId);
      dummy.issueTargetOrder(OrderId.Cripple, u);
      dummy.damageTarget(
        u.handle,
        45,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
    grp.destroy();
    skeleton.kill();
  }
}
