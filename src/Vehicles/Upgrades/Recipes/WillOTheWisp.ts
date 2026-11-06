import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

interface Wisp {
  unit: Unit;
  flames: Effect;
  prey: Unit | undefined;
  timers: Timer[];
}

// A wisp (n023, with A05R: -25% movement speed within 250): 55 a second to every
// enemy within 250 of it. Every 1.5 seconds it flies at 500 a second to a random
// enemy within 800 of the hero, or back to the hero with none
export class WillOTheWisp extends WeaponUpgradeRecipe {
  public readonly cooldown = 1.5;
  public readonly itemTypeId = FourCC("I0D0");
  public readonly merchantItemTypeId = FourCC("I0D1");
  public readonly recipe: number[] = [FourCC("I05O"), FourCC("I005")];

  private readonly wisps = new Map<number, Wisp>();
  private readonly wispUnitId: number = FourCC("n023");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const hero = vehicle.unit;
    const unit = Unit.create(owner, this.wispUnitId, hero.x, hero.y);
    const wisp: Wisp = {
      unit,
      flames: Effect.createAttachment(
        "Abilities/Spells/NightElf/Immolation/ImmolationTarget.mdl",
        unit,
        "origin",
      ),
      prey: undefined,
      timers: [],
    };
    this.wisps.set(itemId, wisp);

    const flit = TimerUtils.newTimer();
    flit.start(0.05, true, () => {
      const to =
        wisp.prey != null && wisp.prey.isAlive() ? wisp.prey : vehicle.unit;
      const dx = to.x - unit.x;
      const dy = to.y - unit.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d <= 25) {
        unit.x = to.x;
        unit.y = to.y;
        return;
      }
      unit.x += (25 * dx) / d;
      unit.y += (25 * dy) / d;
    });

    const burn = TimerUtils.newTimer();
    burn.start(1, true, () => {
      const at = Point.create(unit.x, unit.y);
      const grp = Group.fromRange(250, at);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        Effect.createAttachment(
          "Abilities/Spells/NightElf/Immolation/ImmolationDamage.mdl",
          u,
          "head",
        ).destroy();
        vehicle.unit.damageTarget(
          u.handle,
          55,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_NORMAL,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();
      at.destroy();
    });

    const hop = TimerUtils.newTimer();
    hop.start(this.cooldown, true, () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      wisp.prey = this.randomEnemy(vehicle.unit, owner);
    });
    wisp.timers.push(flit, burn, hop);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const wisp = this.wisps.get(itemId);
    this.wisps.delete(itemId);
    if (wisp == null) return;
    for (const t of wisp.timers) TimerUtils.releaseTimer(t);
    wisp.flames.destroy();
    wisp.unit.destroy();
  }

  private randomEnemy(hero: Unit, owner: MapPlayer): Unit | undefined {
    const enemies: Unit[] = [];
    const grp = Group.fromRange(800, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();
    if (enemies.length === 0) return undefined;
    return enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
  }
}
