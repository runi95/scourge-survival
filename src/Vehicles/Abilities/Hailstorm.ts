import { Effect, Trigger, Unit } from "w3ts";
import { BlightRule, hasRule } from "../../Game/Blight";
import { GameMap } from "../../Game/GameMap";
import { isStandable } from "../../Utility/Ground";
import { StunUtils } from "../../Utility/StunUtils";
import { TimerUtils } from "../../Utility/TimerUtils";

// One mark under the hero and up to SPOTS more on its island within SPREAD
// of it, at least APART from each other; ice falls on each, hitting the hero
// within RADIUS of it
const SPOTS = 10;
const SPREAD = 700;
const RADIUS = 125;
const APART = 1.5 * RADIUS;
// From the marks to the ice landing. BlizzardTarget.mdl's shards land FALL
// after it is made, 1000 below where they start (its Birth), on ground the
// size of its Blizzard's area at scale 1
const WARNING = 1.5;
const FALL = 0.8;
const BLIZZARD_AREA = 200;
const TICK = 0.03125;
// An impact's damage, below Dark Mastery and from it up
const DAMAGE = 700;
const MASTERED_DAMAGE = 1050;
const MARK = "war3mapImported/TentacleWarning.mdx";
// TentacleWarning.mdx's ring at scale 1 (tools/assets/tentacle_warning)
const RING = 74;
const ICE = "Abilities/Spells/Human/Blizzard/BlizzardTarget.mdl";

// The Elder Frost Wyrm marks the ground under its hero and round it, and ice
// falls on every mark at once: the hero has to find a gap
export class Hailstorm {
  // An Exhume Corpses copy: the Elder Frost Wyrm casts it whenever its mana
  // is full
  private readonly hailstormAbilityId = FourCC("A089");
  private readonly storming = new Set<number>();

  constructor() {
    const trig = Trigger.create();
    trig.addAction(() => {
      if (GetSpellAbilityId() !== this.hailstormAbilityId) return;

      const wyrm = Unit.fromEvent();
      const playerId = wyrm.owner.id - 9;
      const hero = GameMap.PLAYER_VEHICLES[playerId].unit;
      if (hero == null || !hero.isAlive()) return;
      if (this.storming.has(wyrm.id)) return;

      this.storm(wyrm, playerId, hero.x, hero.y);
    });
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_CAST);
  }

  private storm(wyrm: Unit, playerId: number, x: number, y: number) {
    this.storming.add(wyrm.id);
    const spots = this.spots(playerId, x, y);
    const marks = spots.map(([sx, sy]) => {
      const mark = Effect.create(MARK, sx, sy);
      mark.scale = RADIUS / RING;
      return mark;
    });
    const damage = hasRule(playerId, BlightRule.DARK_MASTERY)
      ? MASTERED_DAMAGE
      : DAMAGE;

    const fallTicks = Math.round(FALL / TICK);
    const warningTicks = Math.round(WARNING / TICK);
    let ticks = 0;
    const t = TimerUtils.newTimer();
    t.start(TICK, true, () => {
      ticks++;
      const falling = ticks - (warningTicks - fallTicks);
      if (
        falling < 0 &&
        (!wyrm.isAlive() || StunUtils.isDisabled(wyrm.handle))
      ) {
        TimerUtils.releaseTimer(t);
        for (const mark of marks) mark.destroy();
        this.storming.delete(wyrm.id);
        return;
      }
      if (falling < 0) return;

      if (falling === 0) {
        for (const [sx, sy] of spots) {
          const ice = Effect.create(ICE, sx, sy);
          ice.scale = RADIUS / BLIZZARD_AREA;
          ice.destroy();
        }
        return;
      }
      if (falling < fallTicks) return;

      TimerUtils.releaseTimer(t);
      this.storming.delete(wyrm.id);
      for (const mark of marks) mark.destroy();
      this.strike(wyrm, playerId, spots, damage);
    });
  }

  // The hero's spot, then random standable ones round it
  private spots(playerId: number, x: number, y: number): [number, number][] {
    const spots: [number, number][] = [[x, y]];
    for (let tries = 0; tries < 40 * SPOTS && spots.length <= SPOTS; tries++) {
      const angle = GetRandomReal(0, 2 * Math.PI);
      const distance = SPREAD * Math.sqrt(GetRandomReal(0, 1));
      const sx = x + distance * Math.cos(angle);
      const sy = y + distance * Math.sin(angle);
      if (!isStandable(playerId, sx, sy)) continue;
      if (
        spots.some(([ox, oy]) => (ox - sx) ** 2 + (oy - sy) ** 2 < APART ** 2)
      ) {
        continue;
      }
      spots.push([sx, sy]);
    }
    return spots;
  }

  private strike(
    wyrm: Unit,
    playerId: number,
    spots: [number, number][],
    damage: number,
  ) {
    const hero = GameMap.PLAYER_VEHICLES[playerId].unit;
    if (hero == null || !hero.isAlive()) return;
    const hit = spots.some(
      ([sx, sy]) => (hero.x - sx) ** 2 + (hero.y - sy) ** 2 <= RADIUS ** 2,
    );
    if (!hit) return;

    wyrm.damageTarget(
      hero.handle,
      damage,
      false,
      false,
      ATTACK_TYPE_NORMAL,
      DAMAGE_TYPE_NORMAL,
      WEAPON_TYPE_WHOKNOWS,
    );
  }
}
