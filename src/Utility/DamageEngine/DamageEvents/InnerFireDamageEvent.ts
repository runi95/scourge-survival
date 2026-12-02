import { Unit } from "w3ts";
import { GameMap } from "../../../Game/GameMap";
import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";
import { TimerUtils } from "../../TimerUtils";
import { Globals } from "../../Globals";

export class InnerFireDamageEvent implements DamageEvent {
  public static READY_INSTANCES = 0;

  // By player id, while on its 60 s cooldown
  private readonly cooling: boolean[] = [];

  private readonly dummyUnitId: number = FourCC("u000");
  private readonly innerFireAbilityId: number = FourCC("A00Z");

  public event(damageInstance: ExtendedDamageInstance): void {
    if (damageInstance.damage < 1) return;
    if (damageInstance.targetOwningPlayerId > 8) return;
    if (damageInstance.sourceOwningPlayerId < 9) return;
    if (InnerFireDamageEvent.READY_INSTANCES === 0) return;

    const vehicle =
      GameMap.PLAYER_VEHICLES[damageInstance.targetOwningPlayerId];
    if (vehicle.unit == null) return;

    const innerFireLevel = vehicle.upgradeMap.get("Inner Fire") ?? 0;
    if (innerFireLevel < 1) return;

    const playerId = damageInstance.targetOwningPlayerId;
    if (this.cooling[playerId]) return;

    InnerFireDamageEvent.READY_INSTANCES--;
    this.cooling[playerId] = true;

    const owner = vehicle.unit.owner;
    const { x, y } = vehicle.unit;
    const dummy = Unit.create(owner, this.dummyUnitId, x, y);
    dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
    dummy.addAbility(this.innerFireAbilityId);
    if (innerFireLevel > 1) {
      dummy.setAbilityLevel(this.innerFireAbilityId, innerFireLevel);
    }

    dummy.issueTargetOrder("innerfire", vehicle.unit);

    const t = TimerUtils.newTimer();
    t.start(60, false, () => {
      TimerUtils.releaseTimer(t);
      this.cooling[playerId] = false;
      InnerFireDamageEvent.READY_INSTANCES++;
    });
  }
}
