import { BlightRule } from "../Blight";
import { GameMap } from "../GameMap";
import { Armor } from "./Armor";
import { AttackSpeed } from "./AttackSpeed";
import type { CreepUpgrade } from "./CreepUpgrade";
import { creepUpgradeTypes } from "./CreepUpgrades";
import type { CreepWaveUpgrade } from "./CreepWaveUpgrade";
import { Damage } from "./Damage";
import { Health } from "./Health";

// An upgrade on the scoreboard; missed: the Blight rule that would have
// given it, from a Blight level above the player's
export type ShownCreepUpgrade = CreepWaveUpgrade & { missed?: BlightRule };

// The levels a player's Scourge researches, from the shared roll in
// GameMap.WAVES and the player's Blight level
export interface CreepUpgradePlan {
  // Researched when the player's game starts
  start: CreepWaveUpgrade[];
  // By wave index, researched as the wave starts
  waves: CreepWaveUpgrade[][];
  // By wave index, all the wave can give at the highest Blight level: its
  // two picks and its bonus, the ones the player's level leaves out missed
  shown: ShownCreepUpgrade[][];
}

function upgradeOfType(type: new () => CreepUpgrade): CreepUpgrade {
  return creepUpgradeTypes.find((upgrade) => upgrade instanceof type);
}

// A player's plan at a Blight level: the one they chose, or one they are
// looking at in the setup menu
export function planCreepUpgrades(blight: number): CreepUpgradePlan {
  const levels = new Map<CreepUpgrade, number>();
  const raise = (upgrade: CreepUpgrade, by: number): CreepWaveUpgrade => {
    const level = Math.min(upgrade.maxLevel, (levels.get(upgrade) ?? 0) + by);
    levels.set(upgrade, level);
    return { upgrade, level };
  };

  const start: CreepWaveUpgrade[] = [];
  if (blight >= BlightRule.UNYIELDING) {
    start.push(raise(upgradeOfType(Health), 4), raise(upgradeOfType(Armor), 4));
  }
  if (blight >= BlightRule.RUTHLESS) {
    start.push(
      raise(upgradeOfType(Damage), 4),
      raise(upgradeOfType(AttackSpeed), 4),
    );
  }

  const festering = blight >= BlightRule.FESTERING;
  const darkGifts = blight >= BlightRule.DARK_GIFTS;
  const step = blight >= BlightRule.EMPOWERED ? 2 : 1;
  const waves: CreepWaveUpgrade[][] = [];
  const shown: ShownCreepUpgrade[][] = [];
  for (const { wave, upgrades } of GameMap.WAVES) {
    const planned: CreepWaveUpgrade[] = [];
    const column: ShownCreepUpgrade[] = [];
    // The first two in the wave's order the player hasn't maxed: never the
    // same upgrade, so raising one can't max the other. The second only with
    // Festering; without it, shown at the level it would have raised it to
    const picks = upgrades
      .filter((u) => (levels.get(u) ?? 0) < u.maxLevel)
      .slice(0, 2);
    picks.forEach((upgrade, i) => {
      if (i > 0 && !festering) {
        const level = Math.min(
          upgrade.maxLevel,
          (levels.get(upgrade) ?? 0) + step,
        );
        column.push({ upgrade, level, missed: BlightRule.FESTERING });
        return;
      }
      const raised = raise(upgrade, step);
      planned.push(raised);
      column.push(raised);
    });
    for (const upgrade of wave.bonusUpgrades ?? []) {
      if (darkGifts) {
        planned.push({ upgrade, level: 1 });
        column.push({ upgrade, level: 1 });
      } else {
        column.push({ upgrade, level: 1, missed: BlightRule.DARK_GIFTS });
      }
    }
    waves.push(planned);
    shown.push(column);
  }

  return { start, waves, shown };
}
