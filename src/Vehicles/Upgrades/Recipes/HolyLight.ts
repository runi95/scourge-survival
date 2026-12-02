import { Effect, Item, MapPlayer, Point, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../Vehicle";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../Utility/Globals";
import { Group } from "../../../Utility/Group";
import { WeaponTimers } from "../../../Utility/WeaponTimers";

export class HolyLight extends WeaponUpgradeRecipe {
  public readonly cooldown = 6;
  public readonly itemTypeId = FourCC("I0GE");
  public readonly merchantItemTypeId = FourCC("I0GF");
  public readonly recipe: number[] = [FourCC("I0GD"), FourCC("I0GD")];

  private readonly timers = new WeaponTimers();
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
      // Holy Light is refused on a unit at full life: show only its light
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

    this.timers.start(itemId, this.cooldown, cast);
    cast();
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
