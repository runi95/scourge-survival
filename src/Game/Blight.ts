import { GameMap } from "./GameMap";

export const MAX_BLIGHT = 12;

// Each rule is in force from the Blight level of its number up
export enum BlightRule {
  CHAMPIONS = 1,
  NO_INCOME = 2,
  FESTERING = 3,
  DARK_MASTERY = 4,
  RESTLESS = 5,
  EMPTY_COFFERS = 6,
  EMPOWERED = 7,
  CREEPING_BLIGHT = 8,
  SCARCE_REROLLS = 9,
  FORTIFIED = 10,
  RUTHLESS = 11,
  UNBOUND = 12,
}

export interface BlightLevel {
  // The rule it adds
  name: string;
  description: string;
  color: string;
}

// From green at Blight 0 through yellow and orange to red at Blight 12
export const BLIGHT_LEVELS: BlightLevel[] = [
  {
    name: "Base game",
    description: "The Scourge gets 1 random upgrade at the start of every wave",
    color: "ff20c000",
  },
  {
    name: "Champions",
    description:
      "At least one creep in every wave is a champion: larger, with |cffffcc00x3|r the life and |cffffcc00x2|r the damage",
    color: "ff58c300",
  },
  {
    name: "No Income",
    description: "Income is no longer gained between waves",
    color: "ff90c600",
  },
  {
    name: "Festering",
    description:
      "The Scourge gets |cffffcc00+2|r upgrades a wave instead of |cffffcc00+1|r",
    color: "ffc7c900",
  },
  {
    name: "Dark Mastery",
    description: "Boss abilities are stronger",
    color: "ffffcc00",
  },
  {
    name: "Restless",
    description:
      "No pause between waves: the next wave starts as soon as the last creep dies",
    color: "ffffbc04",
  },
  {
    name: "Empty Coffers",
    description:
      "You start with |cffffcc00300|r gold instead of |cffffcc00500|r",
    color: "ffffab07",
  },
  {
    name: "Empowered",
    description:
      "Each Scourge upgrade adds |cffffcc00+2|r levels instead of |cffffcc00+1|r",
    color: "fffe9b0b",
  },
  {
    name: "Creeping Blight",
    description:
      "Blight spreads across your island after every wave. You take damage for every second you stand on it",
    color: "fffe8a0e",
  },
  {
    name: "Scarce Rerolls",
    description: "No free rerolls from waves",
    color: "fffe680b",
  },
  {
    name: "Fortified",
    description:
      "The Scourge starts with |cffffcc004|r levels of Hit Points upgrades and |cffffcc004|r of Armor upgrades",
    color: "ffff4709",
  },
  {
    name: "Ruthless",
    description:
      "The Scourge starts with |cffffcc004|r levels of Attack Damage upgrades and |cffffcc004|r of Attack Speed upgrades",
    color: "ffff2506",
  },
  {
    name: "Unbound",
    description: "Bosses gain a second ability",
    color: "ffff0303",
  },
];

// The levels with a crown achievement
export const CROWNS: { level: number; name: string }[] = [
  { level: 0, name: "Tainted" },
  { level: 4, name: "Withered" },
  { level: 8, name: "Corrupted" },
  { level: 12, name: "Desolate" },
];

export function hasRule(playerId: number, rule: BlightRule): boolean {
  return (GameMap.PLAYER_BLIGHT[playerId] ?? 0) >= rule;
}

export function blightText(level: number): string {
  return `|c${BLIGHT_LEVELS[level].color}Blight ${level}|r`;
}

export function parseBlight(text: string): number | undefined {
  const level = Number(text);
  if (!(level >= 0 && level <= MAX_BLIGHT) || level !== Math.floor(level)) {
    return undefined;
  }
  return level;
}
