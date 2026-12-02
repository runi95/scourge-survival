import { Trigger, Unit } from "w3ts";
import { GameMap } from "../../Game/GameMap";

export class ManaLeech {
  constructor() {
    const manaLeechTrig = Trigger.create();
    manaLeechTrig.addAction(() => {
      const killingUnit = GetKillingUnit();
      if (killingUnit == null) return;

      const trig = Unit.fromHandle(killingUnit);
      const vehicle = GameMap.PLAYER_VEHICLES[trig.owner.id];
      if (vehicle?.unit == null) return;

      const manaLeechLevel = vehicle.upgradeMap.get("Mana Leech") ?? 0;
      if (manaLeechLevel < 1) return;

      vehicle.unit.mana = vehicle.unit.mana + 5 * manaLeechLevel;
    });
    manaLeechTrig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_DEATH);
  }
}
