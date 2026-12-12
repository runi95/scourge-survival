import { Effect, Point, Trigger, Unit } from "w3ts";
import { BlightRule, hasRule } from "../../Game/Blight";
import { GameMap } from "../../Game/GameMap";
import { ColossalGargoyleLandingDamageEvent } from "../../Utility/DamageEngine/DamageEvents/ColossalGargoyleLandingDamageEvent";
import { StunUtils } from "../../Utility/StunUtils";
import { TimerUtils } from "../../Utility/TimerUtils";

// Where the missiles land: one under the gargoyle and every SPACING out along
// the line to its hero, each hitting the hero within RADIUS of it
const IMPACTS = 9;
const SPACING = 150;
const RADIUS = 100;
// From the marks to the first missile, and between one missile and the next
const WARNING = 0.2;
const VOLLEY = 0.1;
// Ground a missile covers a second, its shortest flight, and its arc's height
// per distance flown
const SPEED = 800;
const SHORTEST = 0.3;
const ARC = 0.25;
const TICK = 0.03125;
// An impact's damage, below Dark Mastery and from it up
const DAMAGE = 600;
const MASTERED_DAMAGE = 900;
const MARK = "war3mapImported/TentacleWarning.mdx";
// TentacleWarning.mdx's ring at scale 1 (tools/assets/tentacle_warning)
const RING = 74;
const MISSILE = "Abilities/Weapons/GargoyleMissile/GargoyleMissile.mdl";
const IMPACT =
  "Objects/Spawnmodels/Undead/ImpaleTargetDust/ImpaleTargetDust.mdl";

// The Colossal Gargoyle marks the ground along a line to its hero, then
// spits a missile at each mark in turn, nearest first: the further the hero
// is, the longer it has to step out of the line
export class StoneBarrage {
  // An Exhume Corpses copy: the Colossal Gargoyle casts it whenever its mana
  // is full
  private readonly barrageAbilityId = FourCC("A086");
  private readonly firing = new Set<number>();
  private readonly at = Point.create(0, 0);

  constructor() {
    const trig = Trigger.create();
    trig.addAction(() => {
      if (GetSpellAbilityId() !== this.barrageAbilityId) return;

      const gargoyle = Unit.fromEvent();
      const playerId = gargoyle.owner.id - 9;
      const hero = GameMap.PLAYER_VEHICLES[playerId].unit;
      if (hero == null || !hero.isAlive()) return;
      if (this.firing.has(gargoyle.id)) return;

      this.fire(gargoyle, playerId, hero.x, hero.y);
    });
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_CAST);
  }

  private fire(gargoyle: Unit, playerId: number, toX: number, toY: number) {
    this.firing.add(gargoyle.id);
    const { x, y } = gargoyle;
    const angle = Math.atan2(toY - y, toX - x);
    const damage = hasRule(playerId, BlightRule.DARK_MASTERY)
      ? MASTERED_DAMAGE
      : DAMAGE;

    gargoyle.pauseEx(true);
    gargoyle.facing = angle * bj_RADTODEG;

    const marks: Effect[] = [];
    for (let i = 0; i < IMPACTS; i++) {
      const mark = Effect.create(
        MARK,
        x + i * SPACING * Math.cos(angle),
        y + i * SPACING * Math.sin(angle),
      );
      mark.scale = RADIUS / RING;
      marks.push(mark);
    }

    const hit = { hero: false };
    const warningTicks = Math.round(WARNING / TICK);
    const volleyTicks = Math.round(VOLLEY / TICK);
    let ticks = 0;
    let launched = 0;
    const t = TimerUtils.newTimer();
    const finish = () => {
      TimerUtils.releaseTimer(t);
      gargoyle.pauseEx(false);
      this.firing.delete(gargoyle.id);
    };
    t.start(TICK, true, () => {
      ticks++;
      if (
        !gargoyle.isAlive() ||
        StunUtils.isDisabled(gargoyle.handle) ||
        ColossalGargoyleLandingDamageEvent.LANDING.has(gargoyle.id)
      ) {
        for (let i = launched; i < IMPACTS; i++) marks[i].destroy();
        finish();
        return;
      }
      if (ticks < warningTicks + launched * volleyTicks) return;

      if (launched === 0) {
        gargoyle.setAnimation("attack");
        gargoyle.queueAnimation("stand");
      }
      const distance = launched * SPACING;
      this.launch(
        gargoyle,
        playerId,
        damage,
        x + distance * Math.cos(angle),
        y + distance * Math.sin(angle),
        marks[launched],
        hit,
      );
      launched++;
      if (launched === IMPACTS) finish();
    });
  }

  private launch(
    gargoyle: Unit,
    playerId: number,
    damage: number,
    toX: number,
    toY: number,
    mark: Effect,
    hit: { hero: boolean },
  ) {
    const fromX = gargoyle.x;
    const fromY = gargoyle.y;
    this.at.setPosition(fromX, fromY);
    const fromZ = this.at.z + gargoyle.getflyHeight();
    this.at.setPosition(toX, toY);
    const toZ = this.at.z;
    const distance = Math.sqrt((toX - fromX) ** 2 + (toY - fromY) ** 2);
    const flight = Math.max(distance / SPEED, SHORTEST);
    const arc = ARC * distance;

    const missile = Effect.create(MISSILE, fromX, fromY);
    missile.scale = 1.75;
    missile.setYaw(Math.atan2(toY - fromY, toX - fromX));
    missile.z = fromZ;

    let elapsed = 0;
    const t = TimerUtils.newTimer();
    t.start(TICK, true, () => {
      elapsed += TICK;
      const f = Math.min(elapsed / flight, 1);
      missile.setPosition(
        fromX + (toX - fromX) * f,
        fromY + (toY - fromY) * f,
        fromZ + (toZ - fromZ) * f + arc * 4 * f * (1 - f),
      );
      if (f < 1) return;

      TimerUtils.releaseTimer(t);
      missile.destroy();
      mark.destroy();
      Effect.create(IMPACT, toX, toY).destroy();

      const hero = GameMap.PLAYER_VEHICLES[playerId].unit;
      if (hit.hero || hero == null || !hero.isAlive()) return;
      const dx = hero.x - toX;
      const dy = hero.y - toY;
      if (dx * dx + dy * dy > RADIUS * RADIUS) return;

      hit.hero = true;
      gargoyle.damageTarget(
        hero.handle,
        damage,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_NORMAL,
        WEAPON_TYPE_WHOKNOWS,
      );
    });
  }
}
