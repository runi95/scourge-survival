import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Run {
  x: number;
  y: number;
  // Distance run since the last stomp, and which way
  distance: number;
  radians: number;
  timers: Timer[];
}

// Every 4 seconds a stomp (A043: 90 within 300, 1.5 s stun), and 15 more to
// every enemy ground unit within 300 per 100 run since the last stomp, up to
// 165 more. 2 javelins, one more per 100 run, up to 10, fanned out 60 degrees
// the way the hero was running (or facing): 1200 a second for 800, 50 to every
// enemy within 70 of their line
export class Momentum extends WeaponUpgradeRecipe {
  public readonly cooldown = 4;
  public readonly itemTypeId = FourCC("I084");
  public readonly merchantItemTypeId = FourCC("I085");
  public readonly recipe: number[] = [FourCC("I02M"), FourCC("I05H")];

  private readonly runs = new Map<number, Run>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly warStompAbilityId: number = FourCC("A043");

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
      distance: 0,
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
      run.distance += moved;
      run.radians = Atan2(dy, dx);
    });

    const stomps = TimerUtils.newTimer();
    stomps.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const steps = Math.min(11, Math.floor(run.distance / 100));
      // Facing somewhere else since it stopped
      const radians = run.distance < 100 ? hero.facing * MULT : run.radians;
      run.distance = 0;
      this.stomp(hero, owner, steps);
      this.fling(hero, owner, radians, Math.min(10, 2 + steps));
    });
    run.timers.push(pace, stomps);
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

  private stomp(hero: Unit, owner: MapPlayer, steps: number) {
    const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
    dummy.addAbility(this.warStompAbilityId);
    dummy.issueImmediateOrder("stomp");
    if (steps === 0) return;
    for (const u of this.enemies(hero, owner, 300)) {
      if (u.isUnitType(UNIT_TYPE_FLYING)) continue;
      hero.damageTarget(
        u.handle,
        15 * steps,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    }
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
          50,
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
