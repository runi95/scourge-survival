import { GameMap } from "./GameMap";

export enum Race {
  HUMAN = "Human",
  ORC = "Orc",
  UNDEAD = "Undead",
  NIGHT_ELF = "Night Elf",
}

export interface HeroSetup {
  name: string;
  icon: string;
  heroUnitTypeId: number;
  // Its hero abilities (Hero Abilities in its object data), in that order
  abilities: number[];
  // Weapon items, one each: the same weapon as often as it is listed
  startingWeapons: number[];
}

// Heroes are offered in this order, the first picked by default
export interface RaceSetup {
  transportUnitTypeId: number;
  heroes: HeroSetup[];
}

export const RACE_SETUPS: Record<Race, RaceSetup> = {
  [Race.HUMAN]: {
    transportUnitTypeId: FourCC("n004"),
    heroes: [
      {
        name: "Siege Engine",
        icon: "ReplaceableTextures/CommandButtons/BTNSeigeEngine.blp",
        heroUnitTypeId: FourCC("H001"),
        abilities: [
          FourCC("A03O"),
          FourCC("A02I"),
          FourCC("A00U"),
          FourCC("A00F"),
        ],
        startingWeapons: [FourCC("I000")],
      },
      {
        name: "Spellbreaker",
        icon: "ReplaceableTextures/CommandButtons/BTNSpellBreaker.blp",
        heroUnitTypeId: FourCC("H002"),
        abilities: [
          FourCC("A07G"),
          FourCC("A07H"),
          FourCC("A07I"),
          FourCC("A07J"),
        ],
        startingWeapons: [FourCC("I006")],
      },
    ],
  },
  [Race.ORC]: {
    transportUnitTypeId: FourCC("n00J"),
    heroes: [
      {
        name: "War Kodo",
        icon: "ReplaceableTextures/CommandButtons/BTNKotoBeast.blp",
        heroUnitTypeId: FourCC("O000"),
        abilities: [
          FourCC("A00Y"),
          FourCC("A00V"),
          FourCC("A00W"),
          FourCC("A00G"),
        ],
        startingWeapons: [FourCC("I002")],
      },
      {
        name: "Shaman",
        icon: "ReplaceableTextures/CommandButtons/BTNShaman.blp",
        heroUnitTypeId: FourCC("O001"),
        abilities: [
          FourCC("A07K"),
          FourCC("A07L"),
          FourCC("A07M"),
          FourCC("A07N"),
        ],
        startingWeapons: [FourCC("I02M"), FourCC("I02M")],
      },
    ],
  },
  [Race.UNDEAD]: {
    transportUnitTypeId: FourCC("n00K"),
    heroes: [
      {
        name: "Banshee",
        icon: "ReplaceableTextures/CommandButtons/BTNBanshee.blp",
        heroUnitTypeId: FourCC("U000"),
        abilities: [
          FourCC("A04O"),
          FourCC("A02Q"),
          FourCC("A04N"),
          FourCC("A04S"),
        ],
        startingWeapons: [FourCC("I02K")],
      },
      {
        name: "Crypt Fiend",
        icon: "ReplaceableTextures/CommandButtons/BTNCryptFiend.blp",
        heroUnitTypeId: FourCC("U001"),
        abilities: [
          FourCC("A07P"),
          FourCC("A07Q"),
          FourCC("A07R"),
          FourCC("A07S"),
        ],
        startingWeapons: [FourCC("I05K")],
      },
    ],
  },
  [Race.NIGHT_ELF]: {
    transportUnitTypeId: FourCC("n00L"),
    heroes: [
      {
        name: "Huntress",
        icon: "ReplaceableTextures/CommandButtons/BTNHuntress.blp",
        heroUnitTypeId: FourCC("E000"),
        abilities: [
          FourCC("A00S"),
          FourCC("A02O"),
          FourCC("A00R"),
          FourCC("A00Q"),
        ],
        startingWeapons: [FourCC("I04P"), FourCC("I04P")],
      },
      {
        name: "Druid of the Claw",
        icon: "ReplaceableTextures/CommandButtons/BTNDruidOfTheClaw.blp",
        heroUnitTypeId: FourCC("E001"),
        abilities: [
          FourCC("A07Z"),
          FourCC("A080"),
          FourCC("A081"),
          FourCC("A082"),
        ],
        startingWeapons: [FourCC("I05N")],
      },
    ],
  },
};

export const RACES = [Race.HUMAN, Race.ORC, Race.UNDEAD, Race.NIGHT_ELF];

export const MAX_HEROES = Math.max(
  ...RACES.map((race) => RACE_SETUPS[race].heroes.length),
);

export const MAX_HERO_ABILITIES = Math.max(
  ...RACES.map((race) =>
    Math.max(...RACE_SETUPS[race].heroes.map((h) => h.abilities.length)),
  ),
);

export const MAX_STARTING_WEAPONS = Math.max(
  ...RACES.map((race) =>
    Math.max(...RACE_SETUPS[race].heroes.map((h) => h.startingWeapons.length)),
  ),
);

// Set by `npm start` when config.json has "devRace"
declare const DEV_RACE: string | undefined;

export function parseRace(text: string): Race | undefined {
  const key = text
    .toLowerCase()
    .split(" ")
    .join("")
    .split("-")
    .join("")
    .split("_")
    .join("");
  if (key === "human" || key === "hu") return Race.HUMAN;
  if (key === "orc") return Race.ORC;
  if (key === "undead" || key === "ud") return Race.UNDEAD;
  if (key === "nightelf" || key === "elf" || key === "ne")
    return Race.NIGHT_ELF;
  return undefined;
}

export function getRace(whichPlayer: player): Race {
  const race = GetPlayerRace(whichPlayer);
  if (race === RACE_ORC) return Race.ORC;
  if (race === RACE_UNDEAD) return Race.UNDEAD;
  if (race === RACE_NIGHTELF) return Race.NIGHT_ELF;
  return Race.HUMAN;
}

export function initializePlayerRaces(): void {
  const devRace = DEV_RACE != null ? parseRace(DEV_RACE) : undefined;
  for (let i = 0; i < 9; i++) {
    GameMap.PLAYER_RACES[i] = devRace ?? getRace(Player(i));
  }
}
