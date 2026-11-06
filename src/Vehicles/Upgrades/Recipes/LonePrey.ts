import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

// Every second the hero shoots a poisoned arrow (A05B: 40 + 15 every 3s for 9s,
// -50% move fading) at a random enemy within 800. An enemy with no other enemy
// within 300 takes 50% more (A05C: 60 + 22.5 every 3s)
export class LonePrey extends WeaponUpgradeRecipe {
  public readonly cooldown = 1;
  public readonly itemTypeId = FourCC("I0DK");
  public readonly merchantItemTypeId = FourCC("I0DL");
  public readonly recipe: number[] = [FourCC("I04P"), FourCC("I05O")];

  private readonly timers = new Map<number, Timer>();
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
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const enemies: Unit[] = [];
      const grp = Group.fromRange(800, hero.point);
      grp.for((u) => {
        if (this.isVictim(u, owner)) enemies.push(u);
      });
      grp.destroy();
      if (enemies.length === 0) return;

      const target =
        enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
      let alone = true;
      const near = Group.fromRange(300, target.point);
      near.for((o) => {
        if (o !== target && this.isVictim(o, owner)) alone = false;
      });
      near.destroy();

      const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 11);
      dummy.addAbility(alone ? this.loneAbilityId : this.arrowAbilityId);
      dummy.issueTargetOrder("shadowstrike", target);
    });
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const t = this.timers.get(itemId);
    this.timers.delete(itemId);
    TimerUtils.releaseTimer(t);
  }

  private isVictim(u: Unit, owner: MapPlayer): boolean {
    return (
      u.isAlive() &&
      u.isVisible(owner) &&
      u.isEnemy(owner) &&
      !u.isUnitType(UNIT_TYPE_STRUCTURE)
    );
  }
}
