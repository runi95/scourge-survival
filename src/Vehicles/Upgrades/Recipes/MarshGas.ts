import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

interface Coating {
  unit: Unit;
  left: number;
  effect: Effect;
}

interface Swamp {
  coated: Coating[];
  // Enemies a coated spear is on its way to
  aimedAt: Set<Unit>;
  timers: Timer[];
}

// Every 1.25 seconds a spear (u01S: 15, poison A045) at a random enemy within
// 800 that isn't coated, coating it for 6 s. Two coated enemies within 150 of
// each other flash: 70 to every enemy within 200 of each, once, and their
// coatings are gone. One that runs out alone takes 60
export class MarshGas extends WeaponUpgradeRecipe {
  public readonly cooldown = 1.25;
  public readonly itemTypeId = FourCC("I0DW");
  public readonly merchantItemTypeId = FourCC("I0DX");
  public readonly recipe: number[] = [FourCC("I04P"), FourCC("I05O")];

  private readonly swamps = new Map<number, Swamp>();
  private readonly spearUnitId: number = FourCC("u01S");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const swamp: Swamp = {
      coated: [],
      aimedAt: new Set<Unit>(),
      timers: [],
    };
    this.swamps.set(itemId, swamp);

    const spears = TimerUtils.newTimer();
    spears.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const free: Unit[] = [];
      const grp = Group.fromRange(800, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (swamp.aimedAt.has(u)) return;
        if (swamp.coated.some((c) => c.unit === u)) return;

        free.push(u);
      });
      grp.destroy();
      if (free.length === 0) return;
      const target = free[RandomNumberGenerator.random(0, free.length - 1)];

      const spear = Unit.create(owner, this.spearUnitId, hero.x, hero.y);
      spear.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 2);
      spear.issueTargetOrder("attack", target);
      swamp.aimedAt.add(target);
      const d = Math.sqrt((target.x - hero.x) ** 2 + (target.y - hero.y) ** 2);
      const landing = TimerUtils.newTimer();
      landing.start(d / 1000, false, () => {
        TimerUtils.releaseTimer(landing);
        swamp.aimedAt.delete(target);
        if (!target.isAlive()) return;
        swamp.coated.push({
          unit: target,
          left: 6,
          effect: Effect.createAttachment(
            "Units/Undead/PlagueCloud/PlagueCloudtarget.mdl",
            target,
            "origin",
          ),
        });
      });
    });

    const fumes = TimerUtils.newTimer();
    fumes.start(0.25, true, () => this.seep(vehicle.unit, owner, swamp.coated));
    swamp.timers.push(spears, fumes);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const swamp = this.swamps.get(itemId);
    this.swamps.delete(itemId);
    if (swamp == null) return;
    for (const t of swamp.timers) TimerUtils.releaseTimer(t);
    for (const coating of swamp.coated) coating.effect.destroy();
    swamp.coated.length = 0;
  }

  private seep(hero: Unit, owner: MapPlayer, coated: Coating[]) {
    for (let i = coated.length - 1; i >= 0; i--) {
      const coating = coated[i];
      coating.left -= 0.25;
      if (coating.unit.isAlive() && coating.left > 0) continue;
      coated.splice(i, 1);
      coating.effect.destroy();
      // Burned out alone
      if (!coating.unit.isAlive()) continue;
      this.burn(coating.unit.x, coating.unit.y);
      hero.damageTarget(
        coating.unit.handle,
        60,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    }

    for (let i = coated.length - 1; i >= 1; i--) {
      const a = coated[i];
      if (a == null) continue;
      for (let j = i - 1; j >= 0; j--) {
        const b = coated[j];
        const d = (a.unit.x - b.unit.x) ** 2 + (a.unit.y - b.unit.y) ** 2;
        if (d > 150 * 150) continue;
        this.flash(hero, owner, a, b);
        coated.splice(i, 1);
        coated.splice(j, 1);
        // The next pair starts over one step down
        i--;
        break;
      }
    }
  }

  private burn(x: number, y: number) {
    Effect.create(
      "Abilities/Spells/Other/Incinerate/FireLordDeathExplode.mdl",
      x,
      y,
    ).destroy();
  }

  private flash(hero: Unit, owner: MapPlayer, a: Coating, b: Coating) {
    a.effect.destroy();
    b.effect.destroy();
    const burned = new Set<Unit>();
    for (const coating of [a, b]) {
      const { x, y } = coating.unit;
      this.burn(x, y);
      const at = Point.create(x, y);
      const grp = Group.fromRange(200, at);
      grp.for((u) => {
        if (burned.has(u)) return;
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        burned.add(u);
      });
      grp.destroy();
      at.destroy();
    }
    for (const u of burned) {
      hero.damageTarget(
        u.handle,
        70,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    }
  }
}
