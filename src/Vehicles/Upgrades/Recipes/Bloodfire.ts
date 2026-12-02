import { Effect, Item, MapPlayer } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponTimers } from "../../../Utility/WeaponTimers";
import { densest, enemiesInRange } from "../../../Utility/Enemies";

export class Bloodfire extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I0G4");
  public readonly merchantItemTypeId = FourCC("I0G5");
  public readonly recipe: number[] = [FourCC("I035"), FourCC("I035")];

  private readonly timers = new WeaponTimers();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    let wait = 0;
    const tick = () => {
      if (wait > 0) {
        wait -= 1;
        return;
      }

      const hero = vehicle.unit;
      const target = densest(
        enemiesInRange(owner, hero.x, hero.y, 800, { ground: true }),
        200,
      );
      if (target == null) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      wait = this.cooldown - 1;

      hero.life = hero.life * 0.97;
      const missing = 1 - hero.life / hero.maxLife;
      const heat = 1 + 2 * Math.min(1, Math.max(0, missing));
      this.pillar(vehicle, owner, target.x, target.y, 150 * heat);
    };

    this.timers.start(itemId, 1, tick);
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

  // Timed to the model: its pillar strikes at 1.03 s, its Birth lasts 7.2 s
  private pillar(
    vehicle: Vehicle,
    owner: MapPlayer,
    x: number,
    y: number,
    damage: number,
  ): void {
    const effect = Effect.create("war3mapImported/Bloodfire.mdx", x, y);
    let tick = 0;
    const t = TimerUtils.newTimer();
    t.start(0.5, true, () => {
      tick++;
      if (tick === 2) this.burn(vehicle, owner, x, y, damage);
      if (tick >= 4 && tick <= 10 && tick % 2 === 0) {
        this.burn(vehicle, owner, x, y, 30);
      }
      if (tick >= 15) {
        TimerUtils.releaseTimer(t);
        effect.destroy();
      }
    });
  }

  private burn(
    vehicle: Vehicle,
    owner: MapPlayer,
    x: number,
    y: number,
    damage: number,
  ): void {
    for (const u of enemiesInRange(owner, x, y, 200, { ground: true })) {
      vehicle.unit.damageTarget(
        u.handle,
        damage,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_FIRE,
        WEAPON_TYPE_WHOKNOWS,
      );
    }
  }
}
