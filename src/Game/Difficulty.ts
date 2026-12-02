export enum Difficulty {
  NORMAL = "Normal",
  HARD = "Hard",
  BRUTAL = "Brutal",
  NIGHTMARE = "Nightmare",
}

// In the order the selection frame lists them (Lua tables have no order)
export const DIFFICULTIES = [
  Difficulty.NORMAL,
  Difficulty.HARD,
  Difficulty.BRUTAL,
  Difficulty.NIGHTMARE,
];

export interface DifficultySetup {
  color: string;
  description: string;
  // Handicaps of the player's scourge
  life: number;
  damage: number;
}

export const DIFFICULTY_SETUPS: Record<Difficulty, DifficultySetup> = {
  [Difficulty.NORMAL]: {
    color: "ff20c000",
    description: "The game as it is meant to be played.",
    life: 0.75,
    damage: 0.75,
  },
  [Difficulty.HARD]: {
    color: "ffffcc00",
    description: "Creeps have 33% more life and deal 33% more damage.",
    life: 1,
    damage: 1,
  },
  [Difficulty.BRUTAL]: {
    color: "fffe8a0e",
    description: "Creeps have 73% more life and deal 53% more damage.",
    life: 1.3,
    damage: 1.15,
  },
  [Difficulty.NIGHTMARE]: {
    color: "ffff0303",
    description: "Creeps have 133% more life and deal 80% more damage.",
    life: 1.75,
    damage: 1.35,
  },
};

export function parseDifficulty(text: string): Difficulty | undefined {
  const lower = text.toLowerCase();
  for (const difficulty of DIFFICULTIES) {
    if (difficulty.toLowerCase() === lower) return difficulty;
  }
  return undefined;
}
