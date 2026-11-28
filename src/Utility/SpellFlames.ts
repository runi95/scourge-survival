import { Trigger, Unit } from "w3ts";
import { AreaBurn } from "./AreaBurn";
import { TimerUtils } from "./TimerUtils";

export interface Flames {
  // Each pulse's damage and the seconds between pulses, first while under
  // `fullTime` (Hfs1, Hfs2, the Hero Duration), then till `duration` (Hfs3,
  // Hfs4, the Duration)
  damage: number;
  every: number;
  fullTime: number;
  halfDamage: number;
  halfEvery: number;
  duration: number;
  // To the edge of a unit's collision (the ability's area)
  radius: number;
  // The most a pulse deals in all, shared by the units it reaches (Hfs6)
  cap: number;
  air: boolean;
  ground: boolean;
}

interface Cast {
  x: number;
  y: number;
  flames: Flames;
}

// Flame Strike's flames dealt by script on the game's own schedule, so that
// overlapping casts add up: each of the game's pulses gives the units it hits
// a buff (for the interval less 0.01 s) that keeps every other cast's off
// them. A dummy casts the ability for its art, its damage 0. The flames come
// when the channel (Casting Time: 0.8 s on the melee data this map plays on,
// 1.33 s on the custom balance) runs its course, none when it breaks: a pulse
// at once and every `every` while under `fullTime`, then every `halfEvery`
// from `fullTime` while under `duration`. Each pulse's damage is shared
// evenly once it would deal more than the cap in all (2.0.1, recorded: 55 at
// 0.80, 1.13 ... 3.44 and 30 at 4.47 after the order; 5 units take 40 each
// of a 200 cap, 8 take 25)
export class SpellFlames {
  private static trigger: Trigger | undefined;
  // By the dummy's handle id, till its channel ends
  private static readonly casts = new Map<number, Cast>();

  // Orders the dummy to cast at (x, y); false when it refuses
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

  // Made on the first cast: a trigger made while the script loads stops
  // firing in game. The channel ending is its finish when it ran its course,
  // and its end either way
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
