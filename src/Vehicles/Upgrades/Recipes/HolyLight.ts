import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../Utility/Globals";
import { Group } from "../../../Utility/Group";

// Heal + Heal: on purchase and every 4 seconds a dummy at the hero casts Holy
// Light (A06T, the Paladin's: 400 healed, or half of it, 200, as damage to an
// undead enemy) on, in turn:
// - the player's unit within 800 of the hero missing the most life (the hero
//   too; not undead or mechanical ones, which Holy Light can't heal)
// - with none hurt, the nearest enemy undead unit within 800 that isn't
//   magic immune
// - with neither, the hero: the game refuses Holy Light on a unit at full
//   life, so only its light is shown on it
export class HolyLight extends WeaponUpgradeRecipe {
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I0GE");
  public readonly merchantItemTypeId = FourCC("I0GF");
  public readonly recipe: number[] = [FourCC("I0GD"), FourCC("I0GD")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitTypeId: number = FourCC("u000");
  private readonly lightAbilityId: number = FourCC("A06T");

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

      const target = this.mostHurt(hero, owner) ?? this.undead(hero, owner);
      if (target == null) {
        Effect.createAttachment(
          "Abilities/Spells/Human/HolyBolt/HolyBoltSpecialArt.mdl",
          hero,
          "origin",
        ).destroy();
        return;
      }

      const dummy = Unit.create(owner, this.dummyUnitTypeId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
      dummy.addAbility(this.lightAbilityId);
      dummy.issueTargetOrder(OrderId.Holybolt, target);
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

  // The player's unit within 800 of the hero missing the most life, of those
  // Holy Light heals (not undead, not mechanical), or undefined
  private mostHurt(hero: Unit, owner: MapPlayer): Unit | undefined {
    let best: Unit | undefined;
    let most = 1;
    const at = Point.create(hero.x, hero.y);
    const grp = Group.fromRange(800, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (u.owner.id !== owner.id) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_UNDEAD)) return;
      if (u.isUnitType(UNIT_TYPE_MECHANICAL)) return;
      if (u.isIllusion()) return;

      const missing = u.maxLife - u.life;
      if (missing > most) {
        best = u;
        most = missing;
      }
    });
    grp.destroy();
    at.destroy();
    return best;
  }

  // The nearest visible enemy undead unit within 800 of the hero that isn't
  // magic immune, or undefined
  private undead(hero: Unit, owner: MapPlayer): Unit | undefined {
    let best: Unit | undefined;
    let nearest = 800 * 800;
    const at = Point.create(hero.x, hero.y);
    const grp = Group.fromRange(800, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (!u.isUnitType(UNIT_TYPE_UNDEAD)) return;
      if (u.isUnitType(UNIT_TYPE_MAGIC_IMMUNE)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      const dx = u.x - hero.x;
      const dy = u.y - hero.y;
      const d = dx * dx + dy * dy;
      if (d <= nearest) {
        best = u;
        nearest = d;
      }
    });
    grp.destroy();
    at.destroy();
    return best;
  }
}
