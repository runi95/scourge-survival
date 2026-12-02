import { Effect, Item, MapPlayer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { enemiesInRange } from "../../../Utility/Enemies";

export class PhoenixArrow extends WeaponUpgradeRecipe {
  public readonly cooldown = 0.4;
  public readonly itemTypeId = FourCC("I0E0");
  public readonly merchantItemTypeId = FourCC("I0E1");
  public readonly recipe: number[] = [];

  private readonly timers = new WeaponTimers();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const fire = () => {
      const hero = vehicle.unit;
      const target = this.randomEnemy(owner, hero.x, hero.y);
      if (target == null) return;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.fly(hero, owner, hero.x, hero.y, target);
    };
    this.timers.start(itemId, this.cooldown, fire);
    fire();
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

  private randomEnemy(
    owner: MapPlayer,
    x: number,
    y: number,
  ): Unit | undefined {
    const enemies = enemiesInRange(owner, x, y, 800);
    if (enemies.length === 0) return undefined;
    return enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
  }

  private fly(
    hero: Unit,
    owner: MapPlayer,
    x: number,
    y: number,
    target: Unit,
  ) {
    const missile = Effect.create(
      "Abilities/Weapons/PhoenixMissile/Phoenix_Missile.mdl",
      x,
      y,
    );
    missile.z = 100;
    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      const dx = target.x - missile.x;
      const dy = target.y - missile.y;
      const d = Math.sqrt(dx * dx + dy * dy);
      if (d > 36) {
        missile.x += (36 * dx) / d;
        missile.y += (36 * dy) / d;
        missile.setYaw(Atan2(dy, dx));
        return;
      }
      TimerUtils.releaseTimer(t);
      const { x: ax, y: ay } = missile;
      missile.destroy();
      if (!target.isAlive()) return;
      hero.damageTarget(
        target.handle,
        15,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (target.isAlive()) return;

      Effect.create(
        "Abilities/Spells/Other/Incinerate/FireLordDeathExplode.mdl",
        ax,
        ay,
      ).destroy();
      const next = this.randomEnemy(owner, ax, ay);
      if (next == null) return;
      this.fly(hero, owner, ax, ay, next);
    });
  }
}
