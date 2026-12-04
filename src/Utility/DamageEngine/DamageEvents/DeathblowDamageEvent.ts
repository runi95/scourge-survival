import { TextTag } from "w3ts";
import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

export class DeathblowDamageEvent implements DamageEvent {
  public static ARMED: boolean[] = [];

  public event(damageInstance: ExtendedDamageInstance): void {
    if (damageInstance.damage < 1) return;
    if (!damageInstance.isAttack) return;
    if (damageInstance.targetOwningPlayerId > 8) return;
    if (damageInstance.sourceOwningPlayerId < 9) return;
    if (!DeathblowDamageEvent.ARMED[damageInstance.sourceUnitId]) return;

    DeathblowDamageEvent.ARMED[damageInstance.sourceUnitId] = false;
    UnitRemoveAbility(damageInstance.source, FourCC("A01L"));
    damageInstance.damage *= 2;

    const txt = TextTag.create();
    txt.setText(`${Math.floor(damageInstance.damage).toString()}!`, 0.023);
    txt.setPos(
      GetUnitX(damageInstance.target),
      GetUnitY(damageInstance.target),
      BlzGetUnitZ(damageInstance.target),
    );
    txt.setColor(255.0, 0.0, 0.0, 255.0);
    txt.setPermanent(false);
    txt.setLifespan(4.0);
    txt.setVelocity(0, 0.04);
    txt.setFadepoint(2.5);
  }
}
