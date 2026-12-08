import { Effect, Trigger, Unit } from "w3ts";
import { enemiesInRange } from "../../Utility/Enemies";
import { TimerUtils } from "../../Utility/TimerUtils";

export class Maul {
  private readonly maulAbilityId = FourCC("A080");
  private readonly maulOrderId = OrderId("stomp");
  private readonly bearUnitId = FourCC("E002");
  private readonly baseDamage = [50, 90, 130, 170, 210];

  constructor() {
    const trig = Trigger.create();
    trig.addAction(() => {
      if (GetSpellAbilityId() !== this.maulAbilityId) return;

      this.maul(Unit.fromEvent());
    });
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_EFFECT);

    // However the channel ends, his animations play at their own speed again
    const endTrig = Trigger.create();
    endTrig.addAction(() => {
      if (GetSpellAbilityId() !== this.maulAbilityId) return;

      Unit.fromEvent().setTimeScale(1);
    });
    endTrig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_ENDCAST);
  }

  // Up to three rakes a quarter of a second apart, a third of the damage
  // each, as long as he keeps channeling
  private maul(druid: Unit): void {
    const level = druid.getAbilityLevel(this.maulAbilityId);
    const damage = (this.baseDamage[level - 1] + druid.getStrength(true)) / 3;
    const facing = druid.facing * bj_DEGTORAD;

    // A script's animation takes none of the type's tags: the bear's
    // sequences are the model's Alternate ones. A whole swing in each quarter
    // second: the Night Elf's attacks are up to 0.93 s long, the bear's 1.4 s
    const bear = druid.typeId === this.bearUnitId;
    const tag = bear ? " alternate" : "";
    druid.setTimeScale(3.75);

    this.rake(druid, facing, damage, tag);
    let rakes = 2;
    const t = TimerUtils.newTimer();
    t.start(0.25, true, () => {
      // Any order, a stun or his death ends the channel
      if (rakes > 0 && druid.currentOrder === this.maulOrderId) {
        this.rake(druid, facing, damage, tag);
        rakes--;
        return;
      }

      TimerUtils.releaseTimer(t);
      druid.setTimeScale(1);
      if (rakes === 0) druid.queueAnimation(`stand${tag}`);
    });
  }

  private rake(druid: Unit, facing: number, damage: number, tag: string): void {
    const { x, y } = druid;
    druid.setAnimation(`attack${tag}`);
    Effect.create(
      "Abilities/Spells/Other/Stampede/StampedeMissileDeath.mdl",
      x + 150 * Math.cos(facing),
      y + 150 * Math.sin(facing),
    ).destroy();

    for (const u of enemiesInRange(druid.owner, x, y, 300, { unseen: true })) {
      let turn = Math.atan2(u.y - y, u.x - x) - facing;
      while (turn > Math.PI) turn -= 2 * Math.PI;
      while (turn < -Math.PI) turn += 2 * Math.PI;
      if (Math.abs(turn) > Math.PI / 2) continue;

      druid.damageTarget(
        u.handle,
        damage,
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_NORMAL,
        WEAPON_TYPE_WOOD_HEAVY_BASH,
      );
      Effect.createAttachment(
        "Objects/Spawnmodels/Undead/UndeadBlood/UndeadBloodGhoul.mdl",
        u,
        "chest",
      ).destroy();
    }
  }
}
