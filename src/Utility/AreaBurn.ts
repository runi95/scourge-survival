import { Point, Timer, Unit } from "w3ts";
import { Group } from "./Group";
import { TimerUtils } from "./TimerUtils";

export interface Ring {
  // To the edge of a unit's collision, like the game's own areas
  radius: number;
  damage: number;
}

export interface AreaHit {
  source: Unit;
  x: number;
  y: number;
  // Smallest first: a unit takes the first ring that holds it
  rings: Ring[];
  air: boolean;
  ground: boolean;
  // Most one hit deals in all, shared evenly by the units it reaches
  cap?: number;
}

export interface AreaBurnOptions {
  source: Unit;
  around?: Unit;
  x?: number;
  y?: number;
  rings: Ring[];
  // Seconds; the first tick comes at once
  every: number;
  ticks?: number;
  air: boolean;
  ground: boolean;
  cap?: number;
}

// The game's lingering area damage skips units still under its last hit's
// buff, so overlapping copies never stack; these do. Abilities keep only art
export class AreaBurn {
  private timer: Timer | undefined;
  private done = 0;

  private constructor(private readonly options: AreaBurnOptions) {}

  public static start(options: AreaBurnOptions): AreaBurn {
    const burn = new AreaBurn(options);
    burn.timer = TimerUtils.newTimer();
    burn.timer.start(options.every, true, () => burn.tick());
    burn.tick();
    return burn;
  }

  public static hit(hit: AreaHit): Unit[] {
    const { source, x, y, rings, air, ground, cap } = hit;
    const owner = source.owner;
    const units: Unit[] = [];
    const amounts: number[] = [];
    const at = Point.create(x, y);
    // +150: a big unit is reached by its edge
    const grp = Group.fromRange(rings[rings.length - 1].radius + 150, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_MAGIC_IMMUNE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING) ? !air : !ground) return;

      for (const ring of rings) {
        if (!u.inRange(x, y, ring.radius)) continue;
        units.push(u);
        amounts.push(ring.damage);
        return;
      }
    });
    grp.destroy();
    at.destroy();

    const share = cap != null && units.length > 0 ? cap / units.length : -1;
    for (let i = 0; i < units.length; i++) {
      source.damageTarget(
        units[i].handle,
        share >= 0 ? Math.min(amounts[i], share) : amounts[i],
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    }
    return units;
  }

  public stop(): void {
    if (this.timer == null) return;
    TimerUtils.releaseTimer(this.timer);
    this.timer = undefined;
  }

  private tick(): void {
    if (this.timer == null) return;
    const { source, around, rings, ticks, air, ground, cap } = this.options;
    if (around != null && (around.typeId === 0 || !around.isAlive())) {
      this.stop();
      return;
    }

    AreaBurn.hit({
      source,
      x: around != null ? around.x : this.options.x,
      y: around != null ? around.y : this.options.y,
      rings,
      air,
      ground,
      cap,
    });

    this.done++;
    if (ticks != null && this.done >= ticks) this.stop();
  }
}
