import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { StunUtils } from "../../../Utility/StunUtils";

// Every 1.5 seconds the hero shoots the nearest enemy unit within 1000 with a
// storm-charged bullet (2000 a second): 150 + 300 x distance / 1000 (the
// distance when it is fired), stunned for 1 s and knocked 300 straight away
// from the hero over 0.3 s (stopped by cliffs). An enemy that keeps coming
// back is shot from farther away every time
export class StoppingPower extends WeaponUpgradeRecipe {
  public readonly cooldown = 1.5;
  public readonly itemTypeId = FourCC("I070");
  public readonly merchantItemTypeId = FourCC("I071");
  public readonly recipe: number[] = [FourCC("I05D")];

  private readonly timers = new Map<number, Timer>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const fire = () => {
      const hero = vehicle.unit;
      let target: Unit | undefined;
      let nearest = 1000 * 1000;
      const grp = Group.fromRange(1000, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
        if (!u.isVisible(owner)) return;

        const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
        if (d >= nearest) return;
        nearest = d;
        target = u;
      });
      grp.destroy();
      if (target == null) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.shoot(hero, target, Math.sqrt(nearest));
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, fire);
    fire();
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

  private shoot(hero: Unit, target: Unit, distance: number) {
    const bullet = Effect.create(
      "Abilities/Spells/Human/StormBolt/StormBoltMissile.mdl",
      hero.x,
      hero.y,
    );
    bullet.scale = 0.6;
    bullet.z = 80;
    let x = hero.x;
    let y = hero.y;

    const t = TimerUtils.newTimer();
    t.start(0.03125, true, () => {
      const dx = target.x - x;
      const dy = target.y - y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 62.5 && target.isAlive()) {
        x += (62.5 * dx) / d;
        y += (62.5 * dy) / d;
        bullet.x = x;
        bullet.y = y;
        bullet.setYaw(Atan2(dy, dx));
        return;
      }
      TimerUtils.releaseTimer(t);
      bullet.destroy();
      if (!target.isAlive()) return;

      Effect.createAttachment(
        "Abilities/Weapons/Rifle/RifleImpact.mdl",
        target,
        "chest",
      ).destroy();
      Effect.create(
        "Abilities/Spells/Human/StormBolt/StormBoltTarget.mdl",
        target.x,
        target.y,
      ).destroy();
      hero.damageTarget(
        target.handle,
        150 + 300 * Math.min(1, distance / 1000),
        false,
        false,
        ATTACK_TYPE_PIERCE,
        DAMAGE_TYPE_NORMAL,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (!target.isAlive()) return;
      StunUtils.stunUnit(target.handle, 1);
      this.knock(hero, target);
    });
  }

  // 300 straight away from the hero, 30 every 0.03 s
  private knock(hero: Unit, target: Unit) {
    const angle = Atan2(target.y - hero.y, target.x - hero.x);
    const sx = 30 * Math.cos(angle);
    const sy = 30 * Math.sin(angle);
    const flying = target.isUnitType(UNIT_TYPE_FLYING);
    let left = 10;

    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      left--;
      const x = target.x + sx;
      const y = target.y + sy;
      // A cliff stops a ground unit
      const blocked =
        !flying && IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY);
      if (left < 0 || blocked || !target.isAlive()) {
        TimerUtils.releaseTimer(t);
        return;
      }
      target.x = x;
      target.y = y;
      if (!flying && left % 3 === 0) {
        Effect.create(
          "Objects/Spawnmodels/Undead/ImpaleTargetDust/ImpaleTargetDust.mdl",
          x,
          y,
        ).destroy();
      }
    });
  }
}
