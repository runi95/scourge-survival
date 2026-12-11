import { Effect, Point, Trigger, Unit } from "w3ts";
import { GameMap } from "../../Game/GameMap";
import { Globals } from "../../Utility/Globals";
import { isStandable } from "../../Utility/Ground";
import { TimerUtils } from "../../Utility/TimerUtils";

// How far from the hero's spot the tentacles rise: too close together for
// the hero to pass between them
const RADIUS = 128;
// From the cast to the tentacles rising, and how long they stay
const WARNING = 1.5;
const LIFE = 10;
// Where each tentacle's dust trail starts, from the spot, and how far it
// snakes to either side on its way in
const START = 512;
const WIGGLE = 60;
const TICK = 0.03125;
const BURROW = "war3mapImported/TentacleBurrow.mdx";
const BURST = "war3mapImported/TentacleBurst.mdx";

interface Burrow {
  dust: Effect;
  angle: number;
  start: number;
  side: number;
}

// With each Unholy Frenzy (A019), the Deathless Necromancer sends four
// trails of dust under the ground to where the hero stands, and four
// tentacles burst out round the spot where they end. A hero still standing
// there is shut in until they die or wither
export class Tentacles {
  private readonly abilityId = FourCC("A019");
  private readonly tentacleTypeId = FourCC("u033");
  private readonly at = Point.create(0, 0);

  constructor() {
    const trig = Trigger.create();
    trig.addAction(() => {
      if (GetSpellAbilityId() !== this.abilityId) return;

      const caster = Unit.fromEvent();
      const playerId = caster.owner.id - 9;
      const hero = GameMap.PLAYER_VEHICLES[playerId].unit;
      if (hero == null || !hero.isAlive()) return;

      this.mark(caster, playerId, hero.x, hero.y);
    });
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_CAST);
  }

  private mark(caster: Unit, playerId: number, x: number, y: number) {
    const burrows: Burrow[] = [];
    for (let i = 0; i < 4; i++) {
      const angle = (i * Math.PI) / 2;
      const cos = Math.cos(angle);
      const sin = Math.sin(angle);
      if (!isStandable(playerId, x + RADIUS * cos, y + RADIUS * sin)) continue;

      // On the hero's own dry ground all the way (floatability unpathable:
      // no water there, nor under a bridge)
      let start = RADIUS;
      while (start < START) {
        const sx = x + (start + 32) * cos;
        const sy = y + (start + 32) * sin;
        if (!isStandable(playerId, sx, sy)) break;
        if (!IsTerrainPathable(sx, sy, PATHING_TYPE_FLOATABILITY)) break;
        start += 32;
      }
      burrows.push({
        dust: Effect.create(BURROW, x + start * cos, y + start * sin),
        angle,
        start,
        side: GetRandomInt(0, 1) === 0 ? -1 : 1,
      });
    }
    if (burrows.length === 0) return;

    const steps = Math.round(WARNING / TICK);
    let ticks = 0;
    const t = TimerUtils.newTimer();
    t.start(TICK, true, () => {
      ticks++;
      if (!caster.isAlive()) {
        TimerUtils.releaseTimer(t);
        for (const burrow of burrows) burrow.dust.destroy();
        return;
      }

      // In to the tentacle's spot, snaking once from side to side
      const f = ticks / steps;
      for (const burrow of burrows) {
        const distance = burrow.start + (RADIUS - burrow.start) * f;
        const aside =
          burrow.side * WIGGLE * Math.sin(2 * Math.PI * f) * (1 - f);
        const cos = Math.cos(burrow.angle);
        const sin = Math.sin(burrow.angle);
        const px = x + distance * cos - aside * sin;
        const py = y + distance * sin + aside * cos;
        this.at.setPosition(px, py);
        burrow.dust.setPosition(px, py, this.at.z);
      }
      if (ticks < steps) return;

      TimerUtils.releaseTimer(t);
      for (const burrow of burrows) {
        burrow.dust.destroy();
        const tx = x + RADIUS * Math.cos(burrow.angle);
        const ty = y + RADIUS * Math.sin(burrow.angle);
        if (!isStandable(playerId, tx, ty)) continue;

        Effect.create(BURST, tx, ty).destroy();
        // Facing the spot
        const tentacle = Unit.create(
          caster.owner,
          this.tentacleTypeId,
          tx,
          ty,
          (burrow.angle * 180) / Math.PI + 180,
        );
        tentacle.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, LIFE);
        tentacle.setAnimation("birth");
        tentacle.queueAnimation("stand");
      }
    });
  }
}
