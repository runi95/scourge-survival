import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";
import { StunUtils } from "../../../Utility/StunUtils";

const MULT = Math.PI / 180;

interface Hunt {
  treants: Unit[];
  airborne: Set<Unit>;
  timers: Timer[];
}

// Every 15 seconds 2 Treants (e003: 42, 300 life, 15 s) on walkable ground 150
// from the hero. Every 2 seconds each throws the nearest enemy ground unit within
// 200 of it 400 up, stunned for 1.1 s on the way, and the hero looses an arrow
// (1200 a second) at it: 90. Every 1.5 seconds an arrow at the nearest flyer
// within 800: 40
export class Wingshot extends WeaponUpgradeRecipe {
  public readonly cooldown = 15;
  public readonly itemTypeId = FourCC("I0F0");
  public readonly merchantItemTypeId = FourCC("I0F1");
  public readonly recipe: number[] = [FourCC("I04P"), FourCC("I05N")];

  private readonly hunts = new Map<number, Hunt>();
  private readonly treantUnitTypeId: number = FourCC("e003");
  private readonly crowFormAbilityId: number = FourCC("Amrf");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const hunt: Hunt = {
      treants: [],
      airborne: new Set<Unit>(),
      timers: [],
    };
    this.hunts.set(itemId, hunt);

    const summon = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      for (let i = 0; i < 2; i++) {
        const start = RandomNumberGenerator.random(0, 359);
        let x = hero.x;
        let y = hero.y;
        for (let j = 0; j < 12; j++) {
          const radians = (start + 30 * j) * MULT;
          x = hero.x + 150 * Math.cos(radians);
          y = hero.y + 150 * Math.sin(radians);
          if (!IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)) break;
        }
        const unit = Unit.create(owner, this.treantUnitTypeId, x, y);
        unit.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 15);
        unit.setAnimation("birth");
        unit.queueAnimation("stand");
        hunt.treants.push(unit);
      }
    };
    summon();
    const summons = TimerUtils.newTimer();
    summons.start(this.cooldown, true, summon);

    const throws = TimerUtils.newTimer();
    throws.start(2, true, () => {
      for (let i = hunt.treants.length - 1; i >= 0; i--) {
        const treant = hunt.treants[i];
        if (!treant.isAlive()) {
          hunt.treants.splice(i, 1);
          continue;
        }
        const prey = this.nearestOnTheGround(owner, hunt, treant);
        if (prey == null) continue;
        treant.setAnimation("attack");
        treant.queueAnimation("stand");
        this.toss(hunt, prey);
        this.shoot(vehicle.unit, prey, 90);
      }
    });

    const flyers = TimerUtils.newTimer();
    flyers.start(1.5, true, () => {
      const flyer = this.nearestFlyer(owner, vehicle.unit);
      if (flyer != null) this.shoot(vehicle.unit, flyer, 40);
    });
    hunt.timers.push(summons, throws, flyers);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const hunt = this.hunts.get(itemId);
    this.hunts.delete(itemId);
    if (hunt == null) return;
    for (const t of hunt.timers) TimerUtils.releaseTimer(t);
    hunt.treants.length = 0;
  }

  private nearestOnTheGround(
    owner: MapPlayer,
    hunt: Hunt,
    treant: Unit,
  ): Unit | undefined {
    let prey: Unit | undefined;
    let nearest = 0;
    const at = Point.create(treant.x, treant.y);
    const grp = Group.fromRange(200, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;
      if (hunt.airborne.has(u)) return;

      const d = (u.x - treant.x) ** 2 + (u.y - treant.y) ** 2;
      if (prey == null || d < nearest) {
        prey = u;
        nearest = d;
      }
    });
    grp.destroy();
    at.destroy();
    return prey;
  }

  private nearestFlyer(owner: MapPlayer, hero: Unit): Unit | undefined {
    let flyer: Unit | undefined;
    let nearest = 0;
    const grp = Group.fromRange(800, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (!u.isUnitType(UNIT_TYPE_FLYING)) return;

      const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
      if (flyer == null || d < nearest) {
        flyer = u;
        nearest = d;
      }
    });
    grp.destroy();
    return flyer;
  }

  private toss(hunt: Hunt, prey: Unit) {
    hunt.airborne.add(prey);
    StunUtils.stunUnit(prey.handle, 1.1);
    Effect.create(
      "Objects/Spawnmodels/NightElf/EntBirthTarget/EntBirthTarget.mdl",
      prey.x,
      prey.y,
    ).destroy();
    prey.addAbility(this.crowFormAbilityId);
    prey.removeAbility(this.crowFormAbilityId);
    const base = prey.getflyHeight();
    let step = 0;
    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      step++;
      const f = step / 36;
      // Corpses come down the same way
      prey.setflyHeight(base + 1600 * f * (1 - f), 0);
      if (step < 36) return;
      TimerUtils.releaseTimer(t);
      hunt.airborne.delete(prey);
      prey.setflyHeight(base, 0);
    });
  }

  private shoot(hero: Unit, target: Unit, damage: number) {
    const missile = Effect.create(
      "Abilities/Weapons/SearingArrow/SearingArrowMissile.mdl",
      hero.x,
      hero.y,
    );
    missile.z = 90;
    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      const dx = target.x - missile.x;
      const dy = target.y - missile.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 36) {
        missile.x += (36 * dx) / d;
        missile.y += (36 * dy) / d;
        missile.z = 60 + target.getflyHeight();
        missile.setYaw(Atan2(dy, dx));
        return;
      }
      TimerUtils.releaseTimer(t);
      missile.destroy();
      if (!target.isAlive()) return;
      hero.damageTarget(
        target.handle,
        damage,
        false,
        false,
        ATTACK_TYPE_PIERCE,
        DAMAGE_TYPE_NORMAL,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
  }
}
