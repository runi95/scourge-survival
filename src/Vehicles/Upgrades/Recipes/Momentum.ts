import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Run {
  x: number;
  y: number;
  // How far its legs have taken it from where it last threw, and which way it
  // was last heading
  dx: number;
  dy: number;
  radians: number;
  timers: Timer[];
}

// Every 4 seconds 2 javelins, one more per 200 the hero has got from where it
// last threw, up to 10, fanned out 60 degrees the way it was running (or facing):
// 1200 a second for 800, 220 to every enemy within 70 of their line
export class Momentum extends WeaponUpgradeRecipe {
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I084");
  public readonly merchantItemTypeId = FourCC("I085");
  public readonly recipe: number[] = [FourCC("I02M"), FourCC("I05H")];

  private readonly runs = new Map<number, Run>();

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const run: Run = {
      x: vehicle.unit.x,
      y: vehicle.unit.y,
      dx: 0,
      dy: 0,
      radians: vehicle.unit.facing * MULT,
      timers: [],
    };
    this.runs.set(itemId, run);

    const pace = TimerUtils.newTimer();
    pace.start(0.1, true, () => {
      const { x, y } = vehicle.unit;
      const dx = x - run.x;
      const dy = y - run.y;
      run.x = x;
      run.y = y;
      const moved = Math.sqrt(dx * dx + dy * dy);
      if (moved < 1) return;
      // Moved by something else than its legs
      if (moved > 100) return;
      run.dx += dx;
      run.dy += dy;
      run.radians = Atan2(dy, dx);
    });

    const throws = TimerUtils.newTimer();
    throws.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const distance = Math.sqrt(run.dx * run.dx + run.dy * run.dy);
      const javelins = Math.min(10, 2 + Math.floor(distance / 200));
      // Facing somewhere else since it stopped
      const radians = distance < 200 ? hero.facing * MULT : run.radians;
      run.dx = 0;
      run.dy = 0;
      this.fling(hero, owner, radians, javelins);
    });
    run.timers.push(pace, throws);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const run = this.runs.get(itemId);
    this.runs.delete(itemId);
    if (run == null) return;
    for (const t of run.timers) TimerUtils.releaseTimer(t);
  }

  private enemies(hero: Unit, owner: MapPlayer, range: number): Unit[] {
    const enemies: Unit[] = [];
    const grp = Group.fromRange(range, hero.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

      enemies.push(u);
    });
    grp.destroy();
    return enemies;
  }

  private fling(
    hero: Unit,
    owner: MapPlayer,
    radians: number,
    javelins: number,
  ) {
    const { x, y } = hero;
    const enemies = this.enemies(hero, owner, 800);
    const flying: { effect: Effect; dx: number; dy: number }[] = [];
    const hits: { unit: Unit; step: number }[] = [];
    for (let i = 0; i < javelins; i++) {
      const aim = radians + (60 * MULT * (i + 0.5 - javelins / 2)) / javelins;
      const ca = Math.cos(aim);
      const sa = Math.sin(aim);
      for (const u of enemies) {
        const along = (u.x - x) * ca + (u.y - y) * sa;
        const across = -(u.x - x) * sa + (u.y - y) * ca;
        if (along < 0) continue;
        if (across < -70 || across > 70) continue;
        hits.push({ unit: u, step: Math.ceil(along / 60) });
      }
      const effect = Effect.create(
        "Abilities/Weapons/huntermissile/huntermissile.mdl",
        x,
        y,
      );
      effect.z = 120;
      effect.setYaw(aim);
      flying.push({ effect, dx: 60 * ca, dy: 60 * sa });
    }

    let step = 0;
    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      step++;
      for (const javelin of flying) {
        javelin.effect.x += javelin.dx;
        javelin.effect.y += javelin.dy;
      }
      for (const hit of hits) {
        if (hit.step !== step) continue;
        if (!hit.unit.isAlive()) continue;
        hero.damageTarget(
          hit.unit.handle,
          220,
          false,
          false,
          ATTACK_TYPE_PIERCE,
          DAMAGE_TYPE_NORMAL,
          WEAPON_TYPE_WHOKNOWS,
        );
      }
      if (step < 14) return;
      TimerUtils.releaseTimer(t);
      for (const javelin of flying) {
        // Without the sound of their landing, all at once
        javelin.effect.setAlpha(0);
        javelin.effect.setTimeScale(0);
        javelin.effect.destroy();
      }
    });
  }
}
