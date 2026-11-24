import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { Group } from "../../../Utility/Group";

// Flame Strike + Flame Strike, the Blood Mage's blood magic: every 3 s, once
// an enemy ground unit is within 800 of the hero (looked for every second),
// a pillar of blood-red fire (war3mapImported/Bloodfire.mdx: the game's Flame
// Strike, its whole effect in Birth, 7.2 s, the pillar striking at 1.03 s)
// comes down on the enemy ground unit within 800 with the most enemy ground
// units within 200 of it. It costs the hero 3% of its current life (set, not
// dealt: it never kills, and nothing gives it back). When the pillar strikes,
// every enemy ground unit within 200 takes 150 x (1 + 2 x the share of its
// life the hero is missing, the cost paid): 150 at full life, 300 at half,
// up to 450; then the ground burns them for 30 a second for 4 s. All from the
// hero
export class Bloodfire extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I0G4");
  public readonly merchantItemTypeId = FourCC("I0G5");
  public readonly recipe: number[] = [FourCC("I035"), FourCC("I035")];

  private readonly timers = new Map<number, Timer>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    // Seconds until the next pillar may come
    let wait = 0;
    const tick = () => {
      if (wait > 0) {
        wait -= 1;
        return;
      }

      const hero = vehicle.unit;
      const target = this.largestGroup(hero.x, hero.y, owner);
      if (target == null) return;

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      wait = this.cooldown - 1;

      // The price, then how hot it burns for it
      hero.life = hero.life * 0.97;
      const missing = 1 - hero.life / hero.maxLife;
      const heat = 1 + 2 * Math.min(1, Math.max(0, missing));
      this.pillar(vehicle, owner, target.x, target.y, 150 * heat);
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(1, true, tick);
    tick();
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

  // The pillar at (x, y): it strikes at 1 s for damage, the ground burns at
  // 2, 3, 4 and 5 s, the effect is gone at 7.5 s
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
    for (const u of this.enemies(x, y, 200, owner)) {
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

  // The enemy ground unit within 800 with the most enemy ground units within
  // 200 of it, or undefined when there is none
  private largestGroup(
    x: number,
    y: number,
    owner: MapPlayer,
  ): Unit | undefined {
    const enemies = this.enemies(x, y, 800, owner);
    let best: Unit | undefined;
    let most = 0;
    for (const u of enemies) {
      let around = 0;
      for (const v of enemies) {
        const dx = v.x - u.x;
        const dy = v.y - u.y;
        if (dx * dx + dy * dy <= 200 * 200) around++;
      }
      if (around > most) {
        best = u;
        most = around;
      }
    }
    return best;
  }

  // The visible enemy ground units within range of (x, y)
  private enemies(x: number, y: number, range: number, owner: MapPlayer) {
    const enemies: Unit[] = [];
    const at = Point.create(x, y);
    const grp = Group.fromRange(range, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      enemies.push(u);
    });
    grp.destroy();
    at.destroy();
    return enemies;
  }
}
