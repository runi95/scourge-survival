import { Item, MapPlayer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { isTarget } from "../../../Utility/Enemies";

export class LonePrey extends WeaponUpgradeRecipe {
  public readonly cooldown = 1.75;
  public readonly itemTypeId = FourCC("I0DK");
  public readonly merchantItemTypeId = FourCC("I0DL");
  public readonly recipe: number[] = [FourCC("I04P"), FourCC("I05O")];

  private readonly timers = new WeaponTimers();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly arrowAbilityId: number = FourCC("A05B");
  private readonly loneAbilityId: number = FourCC("A05C");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const shoot = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const enemies: Unit[] = [];
      const grp = Group.fromRange(800, hero.point);
      grp.for((u) => {
        if (isTarget(u, owner)) enemies.push(u);
      });
      grp.destroy();
      if (enemies.length === 0) return;

      const target =
        enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
      let alone = true;
      const near = Group.fromRange(300, target.point);
      near.for((o) => {
        if (o !== target && isTarget(o, owner)) alone = false;
      });
      near.destroy();

      const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 11);
      dummy.addAbility(alone ? this.loneAbilityId : this.arrowAbilityId);
      dummy.issueTargetOrder("shadowstrike", target);
    };
    this.timers.start(itemId, this.cooldown, shoot);
    shoot();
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
