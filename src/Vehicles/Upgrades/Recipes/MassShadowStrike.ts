import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

// Shadow Strike + Fan of Knives: every 3 seconds a fan of Shadow Strikes
// (A059: 150, then 30 every 3 s for 9 s and a fading 50% slow) from the hero
// at up to 6 enemy units within 700 of it, each from a dummy of its own:
// those not struck yet (no Shadow Strike buff) first, then the nearest
export class MassShadowStrike extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I0EU");
  public readonly merchantItemTypeId = FourCC("I0EV");
  public readonly recipe: number[] = [FourCC("I05Q"), FourCC("I05R")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly strikeAbilityId: number = FourCC("A059");
  private readonly strikeBuffId: number = FourCC("BEsh");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    const strike = () => {
      const hero = vehicle.unit;
      const fresh: Unit[] = [];
      const struck: Unit[] = [];
      const grp = Group.fromRange(700, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        if (u.getAbilityLevel(this.strikeBuffId) > 0) struck.push(u);
        else fresh.push(u);
      });
      grp.destroy();
      const near = (a: Unit, b: Unit) =>
        (a.x - hero.x) ** 2 +
        (a.y - hero.y) ** 2 -
        ((b.x - hero.x) ** 2 + (b.y - hero.y) ** 2);
      fresh.sort((a, b) => near(a, b));
      struck.sort((a, b) => near(a, b));
      const enemies = [...fresh, ...struck].slice(0, 6);
      if (enemies.length === 0) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const { x, y } = hero;
      for (const target of enemies) {
        const dummy = Unit.create(owner, this.dummyUnitId, x, y);
        dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 11);
        dummy.addAbility(this.strikeAbilityId);
        dummy.issueTargetOrder("shadowstrike", target);
      }
    };
    t.start(this.cooldown, true, strike);
    strike();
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
}
