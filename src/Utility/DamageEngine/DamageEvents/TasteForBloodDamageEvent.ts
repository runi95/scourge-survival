import { MapPlayer, Trigger } from "w3ts";
import { GameMap } from "../../../Game/GameMap";
import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

interface Gain {
  bonus: number;
  typeId: number;
  base: number[];
}

// Every attack a creep lands on the hero for more than 0 damage gives that
// creep +5 base damage for good, on both its weapons
export class TasteForBloodDamageEvent implements DamageEvent {
  // By scourge player id
  public static readonly IS_ENABLED: boolean[] = [];

  // By creep handle: what it has gained, and its type and base damage after
  // its last gain
  private readonly gains = new Map<number, Gain>();

  constructor() {
    const trig = Trigger.create();
    trig.addAction(() => {
      this.gains.delete(GetHandleId(GetTriggerUnit()));
    });
    for (let i = 9; i <= 17; i++) {
      trig.registerPlayerUnitEvent(
        MapPlayer.fromIndex(i),
        EVENT_PLAYER_UNIT_DEATH,
        undefined,
      );
    }
  }

  public event(damageInstance: ExtendedDamageInstance): void {
    if (damageInstance.damage <= 0) return;
    if (!damageInstance.isAttack) return;
    if (
      !TasteForBloodDamageEvent.IS_ENABLED[damageInstance.sourceOwningPlayerId]
    )
      return;
    if (damageInstance.targetOwningPlayerId > 8) return;

    const hero =
      GameMap.PLAYER_VEHICLES[damageInstance.targetOwningPlayerId]?.unit;
    if (hero == null || hero.handle !== damageInstance.target) return;

    const creep = damageInstance.source;
    const typeId = GetUnitTypeId(creep);
    let gain = this.gains.get(damageInstance.sourceUnitId);
    if (gain == null) {
      gain = {
        bonus: 0,
        typeId,
        base: [BlzGetUnitBaseDamage(creep, 0), BlzGetUnitBaseDamage(creep, 1)],
      };
      this.gains.set(damageInstance.sourceUnitId, gain);
    }
    gain.bonus += 5;
    for (const weapon of [0, 1]) {
      const base = BlzGetUnitBaseDamage(creep, weapon);
      // A morph (a Gargoyle back from stone, the Colossal Gargoyle landing)
      // gives it its type's base damage again
      const morphed = typeId !== gain.typeId || base < gain.base[weapon];
      const added = morphed ? gain.bonus : 5;
      BlzSetUnitBaseDamage(creep, base + added, weapon);
      gain.base[weapon] = base + added;
    }
    gain.typeId = typeId;
  }
}
