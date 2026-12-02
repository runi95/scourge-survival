import { Trigger, Unit } from "w3ts";
import { GameMap } from "../../Game/GameMap";
import { Vehicle } from "../Vehicle";

// Cuts the ability's cooldown at that level by 10% per Adept Training level
export function shortenCooldown(
  vehicle: Vehicle,
  abilityId: number,
  abilityLevel: number,
  adeptTrainingLevel: number,
): void {
  const originalCooldown = BlzGetAbilityCooldown(abilityId, abilityLevel - 1);
  if (originalCooldown <= 0) return;

  vehicle.unit.setAbilityCooldown(
    abilityId,
    abilityLevel - 1,
    originalCooldown - originalCooldown * adeptTrainingLevel * 0.1,
  );
}

export class AdeptTraining {
  constructor() {
    const adeptTrainingTrig = Trigger.create();
    adeptTrainingTrig.addAction(() => {
      const triggeringUnit = Unit.fromEvent();
      const { owner } = triggeringUnit;
      const ownerId = owner.id;

      const vehicle = GameMap.PLAYER_VEHICLES[ownerId];
      if (vehicle.unit == null) return;

      const learnedSkill = GetLearnedSkill();
      const skillLevel = GetLearnedSkillLevel();
      vehicle.skillMap.set(learnedSkill, skillLevel);

      const adeptTrainingLevel = vehicle.upgradeMap.get("Adept Training");
      if (adeptTrainingLevel == null) return;

      shortenCooldown(vehicle, learnedSkill, skillLevel, adeptTrainingLevel);
    });

    adeptTrainingTrig.registerAnyUnitEvent(EVENT_PLAYER_HERO_SKILL);
  }
}
