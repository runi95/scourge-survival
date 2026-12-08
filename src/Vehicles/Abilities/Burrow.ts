import { Effect, Trigger, Unit } from "w3ts";
import { enemiesInRange } from "../../Utility/Enemies";
import { lastStandable } from "../../Utility/Ground";
import { StunUtils } from "../../Utility/StunUtils";
import { TimerUtils } from "../../Utility/TimerUtils";

export class Burrow {
  private readonly burrowAbilityId = FourCC("A07P");
  private readonly damage = [40, 80, 120, 160, 200];

  constructor() {
    const trig = Trigger.create();
    trig.addAction(() => {
      if (GetSpellAbilityId() !== this.burrowAbilityId) return;

      this.burrow(Unit.fromEvent(), GetSpellTargetX(), GetSpellTargetY());
    });
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_EFFECT);
  }

  // Half a second digging in (its Morph at double speed), then hidden and
  // untouchable while it tunnels at 1200 a second
  private burrow(fiend: Unit, targetX: number, targetY: number): void {
    const { owner } = fiend;
    const [toX, toY] = lastStandable(
      owner.id,
      fiend.x,
      fiend.y,
      targetX,
      targetY,
    );
    let reselect = false;
    if (GetLocalPlayer() === owner.handle) {
      reselect = IsUnitSelected(fiend.handle, owner.handle);
    }

    fiend.pauseEx(true);
    fiend.setAnimation("morph");
    fiend.setTimeScale(2);
    Effect.create(
      "Objects/Spawnmodels/Undead/ImpaleTargetDust/ImpaleTargetDust.mdl",
      fiend.x,
      fiend.y,
    ).destroy();

    let x = fiend.x;
    let y = fiend.y;
    let digging = 10;
    let dust = 0;
    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      if (digging > 0) {
        if (!fiend.isAlive()) {
          TimerUtils.releaseTimer(t);
          fiend.setTimeScale(1);
          fiend.pauseEx(false);
          return;
        }
        if (--digging > 0) return;
        fiend.setTimeScale(1);
        fiend.show = false;
        fiend.invulnerable = true;
        return;
      }

      const left = Math.sqrt((toX - x) ** 2 + (toY - y) ** 2);
      const step = Math.min(60, left);
      const angle = Math.atan2(toY - y, toX - x);
      x += step * Math.cos(angle);
      y += step * Math.sin(angle);
      fiend.x = x;
      fiend.y = y;
      if (++dust % 2 === 0) {
        Effect.create(
          "Objects/Spawnmodels/Undead/ImpaleTargetDust/ImpaleTargetDust.mdl",
          x,
          y,
        ).destroy();
      }
      if (step < left) return;

      TimerUtils.releaseTimer(t);
      this.emerge(fiend, x, y, reselect);
    });
  }

  private emerge(fiend: Unit, x: number, y: number, reselect: boolean): void {
    fiend.setPosition(x, y);
    fiend.invulnerable = false;
    fiend.show = true;
    fiend.pauseEx(false);
    fiend.setAnimation("morph alternate");
    fiend.queueAnimation("stand");
    if (reselect && GetLocalPlayer() === fiend.owner.handle) {
      SelectUnit(fiend.handle, true);
    }

    Effect.create(
      "Abilities/Spells/Undead/Impale/ImpaleHitTarget.mdl",
      fiend.x,
      fiend.y,
    ).destroy();
    const level = fiend.getAbilityLevel(this.burrowAbilityId);
    for (const u of enemiesInRange(fiend.owner, fiend.x, fiend.y, 200, {
      unseen: true,
      ground: true,
    })) {
      fiend.damageTarget(
        u.handle,
        this.damage[level - 1],
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_NORMAL,
        WEAPON_TYPE_WHOKNOWS,
      );
      if (u.isAlive()) StunUtils.stunUnit(u.handle, 1);
    }
  }
}
