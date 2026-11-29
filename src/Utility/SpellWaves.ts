import { Effect, Timer, Trigger, Unit } from "w3ts";
import { AreaBurn } from "./AreaBurn";
import { TimerUtils } from "./TimerUtils";

export interface Waves {
  // How many, and the seconds between their starts: the ability's Number of
  // Waves (Hbz1) and Casting Time (acas)
  count: number;
  every: number;
  // What a wave deals to every enemy unit within its radius (the ability's
  // area, to the edge of a unit's collision) as it lands
  damage: number;
  radius: number;
  air: boolean;
  ground: boolean;
  // Rain of Fire's burn: every unit a wave hits burns for `damage` a second,
  // 0.01 s after the hit and then every second, till `duration` seconds after
  // the last wave that hit it (Hbz5, and the ability's Duration). It shows
  // the game's burn art (BNrd's), which the ability gives nobody at Hbz5 0
  burn?: { damage: number; duration: number };
}

interface Cast {
  order: number;
  x: number;
  y: number;
  waves: Waves;
}

interface Burning {
  unit: Unit;
  // Seconds after the effect: its first tick and when it goes out
  from: number;
  until: number;
}

// Blizzard's and Rain of Fire's waves dealt by script on the game's own
// schedule, so that overlapping casts add up: each of the game's waves gives
// the units it hits a buff (for the Casting Time less 0.01 s) that keeps every
// other cast of the ability off them. A dummy casts the ability for its art,
// its damage 0. From the cast's effect, wave k starts k Casting Times later
// and lands 0.9 s after it starts; a broken channel starts no more waves,
// though those started still land. Rain of Fire's burn ticks 0.01 s after
// each wave lands, every second, 3 s past the last (2.0.1, recorded)
export class SpellWaves {
  private static trigger: Trigger | undefined;
  // By the dummy's handle id, till its effect
  private static readonly casts = new Map<number, Cast>();
  // The burn art on burning units by handle id, one however many casts burn
  // a unit, with how many do
  private static readonly fires = new Map<
    number,
    { effect: Effect; casts: number }
  >();

  private static ignite(u: Unit) {
    const fire = SpellWaves.fires.get(u.id);
    if (fire != null) {
      fire.casts++;
      return;
    }
    SpellWaves.fires.set(u.id, {
      effect: Effect.createAttachment(
        "Abilities/Spells/Human/FlameStrike/FlameStrikeDamageTarget.mdl",
        u,
        "origin",
      ),
      casts: 1,
    });
  }

  private static douse(id: number) {
    const fire = SpellWaves.fires.get(id);
    if (fire == null) return;
    fire.casts--;
    if (fire.casts > 0) return;
    SpellWaves.fires.delete(id);
    fire.effect.destroy();
  }

  // Orders the dummy to cast at (x, y); false when it refuses
  public static cast(
    dummy: Unit,
    order: number,
    x: number,
    y: number,
    waves: Waves,
  ): boolean {
    SpellWaves.listen();
    SpellWaves.casts.set(dummy.id, { order, x, y, waves });
    if (dummy.issueOrderAt(order, x, y)) return true;
    SpellWaves.casts.delete(dummy.id);
    return false;
  }

  // Made on the first cast: a trigger made while the script loads stops
  // firing in game
  private static listen() {
    if (SpellWaves.trigger != null) return;
    SpellWaves.trigger = Trigger.create();
    SpellWaves.trigger.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_EFFECT);
    SpellWaves.trigger.addAction(() => {
      const dummy = Unit.fromEvent();
      const cast = SpellWaves.casts.get(dummy.id);
      if (cast == null) return;
      SpellWaves.casts.delete(dummy.id);
      SpellWaves.fall(dummy, cast);
    });
  }

  private static fall(dummy: Unit, cast: Cast) {
    const { order, x, y, waves } = cast;
    const burning = new Map<number, Burning>();
    let started = 0;
    let burnTimer: Timer | undefined;
    let burnTicks = 0;
    let firstTick = 0;

    const burn = () => {
      const now = firstTick + burnTicks;
      burnTicks++;
      const out: number[] = [];
      burning.forEach((b, id) => {
        if (now >= b.until - 0.001 || !b.unit.isAlive()) {
          out.push(id);
          return;
        }
        if (now < b.from - 0.001) return;
        dummy.damageTarget(
          b.unit.handle,
          waves.burn.damage,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      for (const id of out) {
        burning.delete(id);
        SpellWaves.douse(id);
      }
      // Out: a later wave that hits starts it again
      if (burning.size === 0) {
        TimerUtils.releaseTimer(burnTimer);
        burnTimer = undefined;
      }
    };

    const land = (at: number) => {
      const hit = AreaBurn.hit({
        source: dummy,
        x,
        y,
        rings: [{ radius: waves.radius, damage: waves.damage }],
        air: waves.air,
        ground: waves.ground,
      });
      if (waves.burn == null) return;

      for (const u of hit) {
        const b = burning.get(u.id);
        if (b == null) {
          burning.set(u.id, {
            unit: u,
            from: at + 0.01,
            until: at + waves.burn.duration,
          });
          SpellWaves.ignite(u);
        } else {
          b.until = at + waves.burn.duration;
        }
      }
      if (burnTimer == null && burning.size > 0) {
        burnTimer = TimerUtils.newTimer();
        firstTick = at + 0.01;
        burnTicks = 0;
        const t = burnTimer;
        t.start(0.01, false, () => {
          burn();
          if (burnTimer === t) t.start(1, true, burn);
        });
      }
    };

    const t = TimerUtils.newTimer();
    const wave = () => {
      if (started > 0 && (!dummy.isAlive() || dummy.currentOrder !== order)) {
        TimerUtils.releaseTimer(t);
        return;
      }
      const at = started * waves.every + 0.9;
      started++;
      const landing = TimerUtils.newTimer();
      landing.start(0.9, false, () => {
        TimerUtils.releaseTimer(landing);
        land(at);
      });
      if (started >= waves.count) {
        TimerUtils.releaseTimer(t);
      } else {
        t.start(waves.every, false, wave);
      }
    };
    wave();
  }
}
