import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

// Every 2 seconds an arrow (120, 1200 a second) at the enemy with the least
// life within 800. If it kills, it flies on from there to the enemy with the
// least life within 600 of it for 40 more, up to 10 times
export class PhoenixArrow extends WeaponUpgradeRecipe {
  public readonly cooldown = 2;
  public readonly itemTypeId = FourCC("I0E0");
  public readonly merchantItemTypeId = FourCC("I0E1");
  public readonly recipe: number[] = [FourCC("I04P"), FourCC("I04P")];

  private readonly timers = new Map<number, Timer>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      const target = this.weakest(owner, hero.x, hero.y, 800);
      if (target == null) return;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.fly(hero, owner, hero.x, hero.y, target, 120, 0);
    });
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

  private weakest(
    owner: MapPlayer,
    x: number,
    y: number,
    range: number,
  ): Unit | undefined {
    let weakest: Unit | undefined;
    const at = Point.create(x, y);
    const grp = Group.fromRange(range, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (weakest != null && u.life >= weakest.life) return;

      weakest = u;
    });
    grp.destroy();
    at.destroy();
    return weakest;
  }

  private fly(
    hero: Unit,
    owner: MapPlayer,
    x: number,
    y: number,
    target: Unit,
    damage: number,
    rebirths: number,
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
      // Its death is the hit
      missile.destroy();
      if (!target.isAlive()) return;
      hero.damageTarget(
        target.handle,
        damage,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (target.isAlive() || rebirths >= 10) return;

      // Reborn from the ashes
      Effect.create(
        "Abilities/Spells/Other/Incinerate/FireLordDeathExplode.mdl",
        ax,
        ay,
      ).destroy();
      const next = this.weakest(owner, ax, ay, 600);
      if (next == null) return;
      this.fly(hero, owner, ax, ay, next, damage + 40, rebirths + 1);
    });
  }
}
