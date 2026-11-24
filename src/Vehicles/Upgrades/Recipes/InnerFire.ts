import { Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../Utility/Globals";
import { Group } from "../../../Utility/Group";

// Heal + Orb of Fire: on purchase and every 3 seconds one of the player's
// units within 800 of the hero (not mechanical ones) is chosen: one without
// Inner Fire first, the most hurt of them; else the most hurt; else the hero.
// Two dummies at the hero cast on it at once: Inner Fire (A06X, the
// Priest's: 25% more attack damage and 5 armor for 30 s) and Heal (A06Y, the
// Heal weapon's at 150; it costs 1 mana and the dummy is left 1, as Heal is
// an order that goes on healing till its target is whole). The game refuses
// Heal on a unit at full life, so a whole one only gets the Inner Fire
export class InnerFire extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I0GG");
  public readonly merchantItemTypeId = FourCC("I0GH");
  public readonly recipe: number[] = [FourCC("I0GD"), FourCC("I00V")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitTypeId: number = FourCC("u000");
  private readonly fireAbilityId: number = FourCC("A06X");
  private readonly healAbilityId: number = FourCC("A06Y");
  private readonly fireBuffId: number = FourCC("Binf");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const cast = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const target = this.choose(hero, owner);

      const fire = Unit.create(owner, this.dummyUnitTypeId, hero.x, hero.y);
      fire.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      fire.addAbility(this.fireAbilityId);
      fire.issueTargetOrder(OrderId.Innerfire, target);

      const heal = Unit.create(owner, this.dummyUnitTypeId, hero.x, hero.y);
      heal.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      heal.addAbility(this.healAbilityId);
      // (the order would go on healing till the target is whole: mana for
      // one heal)
      heal.mana = 1;
      heal.issueTargetOrder(OrderId.Heal, target);
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, cast);
    cast();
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

  // Of the player's units within 800 of the hero (not mechanical), one
  // without Inner Fire first, the most hurt of them; else the most hurt;
  // with nobody else the hero
  private choose(hero: Unit, owner: MapPlayer): Unit {
    let best: Unit = hero;
    let bestScore = -1;
    const at = Point.create(hero.x, hero.y);
    const grp = Group.fromRange(800, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (u.owner.id !== owner.id) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_MECHANICAL)) return;
      if (u.isIllusion()) return;

      const fresh = u.getAbilityLevel(this.fireBuffId) === 0;
      const score = (fresh ? 1000000 : 0) + (u.maxLife - u.life);
      if (score > bestScore) {
        best = u;
        bestScore = score;
      }
    });
    grp.destroy();
    at.destroy();
    return best;
  }
}
