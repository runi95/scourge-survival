import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

// Every 3 seconds nets the enemy unit nearest the hero within 600 and bowls
// it 1000 a second towards the enemy unit within 900 of the hero with the
// most enemies within 250 of it, 200 past it (400 - 900). Every other enemy
// unit within 120 of it on the way takes 140; at the end it takes 140 itself
// and stays held (paused) in the net for 3 s
export class WreckingBall extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I080");
  public readonly merchantItemTypeId = FourCC("I081");
  public readonly recipe: number[] = [FourCC("I002"), FourCC("I05G")];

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
      const enemies: Unit[] = [];
      const grp = Group.fromRange(900, hero.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        enemies.push(u);
      });
      grp.destroy();

      let ball: Unit | undefined;
      let nearest = 600 * 600;
      for (const u of enemies) {
        const d = (u.x - hero.x) ** 2 + (u.y - hero.y) ** 2;
        if (d > nearest) continue;
        ball = u;
        nearest = d;
      }
      if (ball == null) return;

      let target: Unit | undefined;
      let most = 0;
      for (const u of enemies) {
        if (u === ball) continue;
        let around = 0;
        for (const v of enemies) {
          if ((v.x - u.x) ** 2 + (v.y - u.y) ** 2 <= 250 * 250) around++;
        }
        if (around > most) {
          target = u;
          most = around;
        }
      }
      // Alone: straight away from the hero
      const tx = target != null ? target.x : 2 * ball.x - hero.x;
      const ty = target != null ? target.y : 2 * ball.y - hero.y;
      const radians = Atan2(ty - ball.y, tx - ball.x);
      const length = Math.max(
        400,
        Math.min(900, Math.sqrt((tx - ball.x) ** 2 + (ty - ball.y) ** 2) + 200),
      );

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.bowl(hero, owner, ball, radians, length);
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

  private bowl(
    hero: Unit,
    owner: MapPlayer,
    ball: Unit,
    radians: number,
    length: number,
  ) {
    const dx = 30 * Math.cos(radians);
    const dy = 30 * Math.sin(radians);
    const steps = Math.ceil(length / 30);
    // Helpless for the whole run
    BlzPauseUnitEx(ball.handle, true);
    const net = Effect.createAttachment(
      "Abilities/Spells/Orc/Ensnare/ensnareTarget.mdl",
      ball,
      "origin",
    );
    const hit = new Set<Unit>([ball]);
    const at = Point.create(ball.x, ball.y);
    let step = 0;

    const t = TimerUtils.newTimer();
    t.start(0.03, true, () => {
      step++;
      const x = ball.x + dx;
      const y = ball.y + dy;
      const blocked = IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY);
      if (ball.isAlive() && !blocked) {
        ball.x = x;
        ball.y = y;
        if (step % 3 === 0) {
          Effect.create(
            "Abilities/Spells/Orc/Shockwave/ShockwaveMissile.mdl",
            x,
            y,
          ).destroy();
        }
        at.setPosition(x, y);
        const grp = Group.fromRange(120, at);
        grp.for((u) => {
          if (hit.has(u)) return;
          if (!u.isAlive()) return;
          if (!u.isEnemy(owner)) return;
          if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

          hit.add(u);
          hero.damageTarget(
            u.handle,
            140,
            false,
            false,
            ATTACK_TYPE_NORMAL,
            DAMAGE_TYPE_MAGIC,
            WEAPON_TYPE_WHOKNOWS,
          );
        });
        grp.destroy();
        if (step < steps) return;
      }

      TimerUtils.releaseTimer(t);
      at.destroy();
      if (ball.isAlive()) {
        // Back onto ground it can stand on
        ball.setPosition(ball.x, ball.y);
        hero.damageTarget(
          ball.handle,
          140,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      }
      // Still held in the net for 3 seconds
      const release = TimerUtils.newTimer();
      release.start(ball.isAlive() ? 3 : 0, false, () => {
        TimerUtils.releaseTimer(release);
        net.destroy();
        BlzPauseUnitEx(ball.handle, false);
      });
    });
  }
}
