import { GameMap } from "./GameMap";

export const MAX_BLIGHT = 12;

// Each rule is in force from the Blight level of its number up
export enum BlightRule {
  DARK_GIFTS = 1,
  THIN_INCOME = 2,
  RESTLESS = 3,
  FESTERING = 4,
  SCARCE_REROLLS = 5,
  EMPTY_COFFERS = 6,
  CHAMPIONS = 7,
  EMPOWERED = 8,
  COSTLY_REROLLS = 9,
  UNYIELDING = 10,
  RUTHLESS = 11,
  CREEPING_BLIGHT = 12,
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
    description: "No rules: the Scourge gets 1 upgrade a wave.",
    color: "ff20c000",
  },
  {
    name: "Dark Gifts",
    description: "Boss waves give the Scourge their bonus upgrade.",
    color: "ff58c300",
  },
  {
    name: "Thin Income",
    description:
      "Income between waves drops from |cffffcc0010%|r to |cffffcc005%|r of your gold.",
    color: "ff90c600",
  },
  {
    name: "Restless",
    description:
      "No pause between waves: the next wave starts as soon as the last creep dies.",
    color: "ffc7c900",
  },
  {
    name: "Festering",
    description:
      "The Scourge gets |cffffcc002|r upgrades a wave instead of |cffffcc001|r.",
    color: "ffffcc00",
  },
  {
    name: "Scarce Rerolls",
    description: "No free rerolls from waves.",
    color: "ffffbc04",
  },
  {
    name: "Empty Coffers",
    description:
      "You start with |cffffcc00300|r gold instead of |cffffcc00500|r.",
    color: "ffffab07",
  },
  {
    name: "Champions",
    description:
      "One creep in every |cffffcc0010|r spawns as a champion: larger, with |cffffcc003|r times the life and |cffffcc002|r times the damage.",
    color: "fffe9b0b",
  },
  {
    name: "Empowered",
    description:
      "Each Scourge upgrade adds |cffffcc002|r levels instead of |cffffcc001|r.",
    color: "fffe8a0e",
  },
  {
    name: "Costly Rerolls",
    description: "Rerolls cost |cffffcc0075|r gold instead of |cffffcc0050|r.",
    color: "fffe680b",
  },
  {
    name: "Unyielding",
    description:
      "The Scourge starts with |cffffcc004|r levels of Hit Points and |cffffcc004|r of Armor.",
    color: "ffff4709",
  },
  {
    name: "Ruthless",
    description:
      "The Scourge starts with |cffffcc004|r levels of Attack Damage and |cffffcc004|r of Attack Speed.",
    color: "ffff2506",
  },
  {
    name: "Creeping Blight",
    description:
      "Blight spreads across your island after every wave. Standing on it costs your hero more life every second until it steps off.",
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
