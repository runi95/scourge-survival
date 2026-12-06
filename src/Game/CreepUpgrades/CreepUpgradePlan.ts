import { BlightRule, hasRule } from "../Blight";
import { GameMap } from "../GameMap";
import { Armor } from "./Armor";
import { AttackSpeed } from "./AttackSpeed";
import type { CreepUpgrade } from "./CreepUpgrade";
import { creepUpgradeTypes } from "./CreepUpgrades";
import type { CreepWaveUpgrade } from "./CreepWaveUpgrade";
import { Damage } from "./Damage";
import { Health } from "./Health";

// The levels a player's Scourge researches, from the shared roll in
// GameMap.WAVES and the player's Blight level
export interface CreepUpgradePlan {
  // Researched when the player's game starts
  start: CreepWaveUpgrade[];
  // By wave index, researched as the wave starts
  waves: CreepWaveUpgrade[][];
}

function upgradeOfType(type: new () => CreepUpgrade): CreepUpgrade {
  return creepUpgradeTypes.find((upgrade) => upgrade instanceof type);
}

export function planCreepUpgrades(playerId: number): CreepUpgradePlan {
  const levels = new Map<CreepUpgrade, number>();
  const raise = (upgrade: CreepUpgrade, by: number): CreepWaveUpgrade => {
    const level = Math.min(upgrade.maxLevel, (levels.get(upgrade) ?? 0) + by);
    levels.set(upgrade, level);
    return { upgrade, level };
  };

  const start: CreepWaveUpgrade[] = [];
  if (hasRule(playerId, BlightRule.UNYIELDING)) {
    start.push(raise(upgradeOfType(Health), 4), raise(upgradeOfType(Armor), 4));
  }
  if (hasRule(playerId, BlightRule.RUTHLESS)) {
    start.push(
      raise(upgradeOfType(Damage), 4),
      raise(upgradeOfType(AttackSpeed), 4),
    );
  }

  const count = hasRule(playerId, BlightRule.FESTERING) ? 2 : 1;
  const step = hasRule(playerId, BlightRule.EMPOWERED) ? 2 : 1;
  const waves = GameMap.WAVES.map(({ wave, upgrades }) => {
    // The first in the wave's order the player hasn't maxed; two picks are
    // never the same upgrade, so raising one can't max the other
    const planned = upgrades
      .filter((u) => (levels.get(u) ?? 0) < u.maxLevel)
      .slice(0, count)
      .map((u) => raise(u, step));
    if (hasRule(playerId, BlightRule.DARK_GIFTS)) {
      for (const upgrade of wave.bonusUpgrades ?? []) {
        planned.push({ upgrade, level: 1 });
      }
    }
    return planned;
  });

  return { start, waves };
}
