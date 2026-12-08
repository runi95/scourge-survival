import { Effect, Point, Trigger, Unit } from "w3ts";
import { enemiesInRange } from "../../Utility/Enemies";
import { Globals } from "../../Utility/Globals";
import { RandomNumberGenerator } from "../../Utility/RandomNumberGenerator";
import { TimerUtils } from "../../Utility/TimerUtils";

export class Web {
  private readonly webAbilityId = FourCC("A07S");
  private readonly webDummyAbilityId = FourCC("A07T");
  private readonly dummyUnitId = FourCC("u000");
  private readonly lasts = [10, 12, 14];

  constructor() {
    const trig = Trigger.create();
    trig.addAction(() => {
      if (GetSpellAbilityId() !== this.webAbilityId) return;

      this.spin(Unit.fromEvent(), GetSpellTargetX(), GetSpellTargetY());
    });
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_EFFECT);
  }

  private spin(fiend: Unit, x: number, y: number): void {
    const { owner } = fiend;
    const level = fiend.getAbilityLevel(this.webAbilityId);
    const web = this.weave(x, y);
    // Each enemy once, by unit handle id
    const webbed = new Set<number>();

    let ticks = this.lasts[level - 1] * 10;
    const t = TimerUtils.newTimer();
    t.start(0.1, true, () => {
      // The dummy can only cast at what the player sees
      for (const u of enemiesInRange(owner, x, y, 400)) {
        if (webbed.has(u.id)) continue;

        webbed.add(u.id);
        const dummy = Unit.create(owner, this.dummyUnitId, u.x, u.y);
        dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
        dummy.addAbility(this.webDummyAbilityId);
        dummy.setAbilityLevel(this.webDummyAbilityId, level);
        dummy.issueTargetOrder("web", u);
      }
      if (--ticks > 0) return;

      TimerUtils.releaseTimer(t);
      // Its Death sinks and fades it
      web.setTimeScale(1);
      web.destroy();
    });
  }

  // One web over the whole area: Web's ground art, a low tent 250 across
  // whose rim hangs 62 below its origin, widened, flattened and raised so the
  // rim meets the ground
  private weave(x: number, y: number): Effect {
    const web = Effect.create(
      "Abilities/Spells/Undead/Web/WebTarget.mdl",
      x,
      y,
    );
    // The yaw first: setting it rebuilds the matrix
    web.setYaw(RandomNumberGenerator.random(0, 359) * bj_DEGTORAD);
    web.setScaleMatrix(3.8, 3.8, 0.6);
    const ground = Point.create(x, y);
    web.setPosition(x, y, ground.z + 40);
    ground.destroy();

    // Its Stand sways it: held in the Stand's first pose once its Birth has
    // played
    const t = TimerUtils.newTimer();
    t.start(0.5, false, () => {
      TimerUtils.releaseTimer(t);
      web.playAnimation(ANIM_TYPE_STAND);
      web.setTimeScale(0);
    });
    return web;
  }
}
