import { Trigger, Unit } from "w3ts";
import { AreaBurn } from "./AreaBurn";
import { TimerUtils } from "./TimerUtils";

export interface Flames {
  // Hfs1, Hfs2 and Hero Duration, then Hfs3, Hfs4 and Duration
  damage: number;
  every: number;
  fullTime: number;
  halfDamage: number;
  halfEvery: number;
  duration: number;
  radius: number;
  // Hfs6: a pulse's total damage, shared by the units it reaches
  cap: number;
  air: boolean;
  ground: boolean;
}

interface Cast {
  x: number;
  y: number;
  flames: Flames;
}

// Dealt by script so overlapping casts add up: a game pulse's buff shields its
// targets from other casts. Flames come only when the channel runs its course
export class SpellFlames {
  private static trigger: Trigger | undefined;
  private static readonly casts = new Map<number, Cast>();

  public static cast(
    dummy: Unit,
    order: number,
    x: number,
    y: number,
    flames: Flames,
  ): boolean {
    SpellFlames.listen();
    SpellFlames.casts.set(dummy.id, { x, y, flames });
    if (dummy.issueOrderAt(order, x, y)) return true;
    SpellFlames.casts.delete(dummy.id);
    return false;
  }

  // Made on first cast: triggers made at map load stop firing. FINISH fires
  // only when the channel ran its course, ENDCAST either way
  private static listen() {
    if (SpellFlames.trigger != null) return;
    SpellFlames.trigger = Trigger.create();
    SpellFlames.trigger.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_FINISH);
    SpellFlames.trigger.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_ENDCAST);
    SpellFlames.trigger.addAction(() => {
      const dummy = Unit.fromEvent();
      const cast = SpellFlames.casts.get(dummy.id);
      if (cast == null) return;
      SpellFlames.casts.delete(dummy.id);
      if (GetTriggerEventId() === EVENT_PLAYER_UNIT_SPELL_FINISH) {
        SpellFlames.burn(dummy, cast);
      }
    });
  }

  private static burn(dummy: Unit, cast: Cast) {
    const { x, y, flames } = cast;
    const pulses = (damage: number, every: number, ticks: number) =>
      AreaBurn.start({
        source: dummy,
        x,
        y,
        rings: [{ radius: flames.radius, damage }],
        every,
        ticks,
        air: flames.air,
        ground: flames.ground,
        cap: flames.cap,
      });
    pulses(
      flames.damage,
      flames.every,
      Math.floor((flames.fullTime - 0.001) / flames.every) + 1,
    );

    const half = Math.floor(
      (flames.duration - flames.fullTime - 0.001) / flames.halfEvery,
    );
    if (half <= 0) return;
    const t = TimerUtils.newTimer();
    t.start(flames.fullTime + flames.halfEvery, false, () => {
      TimerUtils.releaseTimer(t);
      pulses(flames.halfDamage, flames.halfEvery, half);
    });
  }
}
