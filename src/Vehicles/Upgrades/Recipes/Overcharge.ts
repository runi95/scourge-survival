import { Effect, Item, MapPlayer, Point, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { enemiesInRange } from "../../../Utility/Enemies";

export class Overcharge extends WeaponUpgradeRecipe {
  public readonly cooldown = 1.5;
  public readonly itemTypeId = FourCC("I0GM");
  public readonly merchantItemTypeId = FourCC("I0GN");
  public readonly recipe: number[] = [FourCC("I0F6"), FourCC("I0F6")];

  private readonly timers = new WeaponTimers();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    let gap = this.cooldown;
    let wait = 0;

    const tick = () => {
      wait -= 0.05;

      const hero = vehicle.unit;
      const enemies = enemiesInRange(owner, hero.x, hero.y, 400);
      if (enemies.length === 0) {
        gap = this.cooldown;
        return;
      }
      if (wait > 0.001) return;

      hero.startAbilityCooldown(weaponDummyAbilityIds[weaponIndex], gap);
      // A zap due this tick keeps its overshoot so gaps stay exact; one that
      // waited for an enemy starts afresh
      wait = (wait > -0.05 ? wait : 0) + gap;
      gap = Math.max(0.25, gap * 0.9);

      this.zap(
        hero,
        enemies[RandomNumberGenerator.random(0, enemies.length - 1)],
      );
    };
    this.timers.start(itemId, 0.05, tick);
    tick();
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

  private zap(hero: Unit, target: Unit): void {
    const ground = Point.create(hero.x, hero.y);
    const z1 = ground.z + hero.getflyHeight() + 60;
    ground.setPosition(target.x, target.y);
    const z2 = ground.z + target.getflyHeight() + 60;
    ground.destroy();

    const bolt = AddLightningEx(
      "CLPB",
      false,
      hero.x,
      hero.y,
      z1,
      target.x,
      target.y,
      z2,
    );
    const fade = TimerUtils.newTimer();
    fade.start(0.2, false, () => {
      TimerUtils.releaseTimer(fade);
      DestroyLightning(bolt);
    });

    Effect.createAttachment(
      "Abilities/Weapons/Bolt/BoltImpact.mdl",
      target,
      "origin",
    ).destroy();
    hero.damageTarget(
      target.handle,
      90,
      false,
      false,
      ATTACK_TYPE_NORMAL,
      DAMAGE_TYPE_MAGIC,
      WEAPON_TYPE_WHOKNOWS,
    );
  }
}
