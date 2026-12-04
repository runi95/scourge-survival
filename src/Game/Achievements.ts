import { Difficulty, DIFFICULTIES } from "./Difficulty";
import { Race } from "./Race";

export interface Achievement {
  // Its place in the save file: never change or reuse one
  id: number;
  name: string;
  icon: string;
  disabledIcon: string;
  difficulty: Difficulty;
  // Undefined: won with any race
  race?: Race;
  // The difficulty it makes playable
  unlocks?: Difficulty;
}

// An icon and its greyed out version
type Icons = [string, string];

function gameIcons(name: string): Icons {
  return [
    `ReplaceableTextures/CommandButtons/BTN${name}.blp`,
    `ReplaceableTextures/CommandButtonsDisabled/DISBTN${name}.blp`,
  ];
}

function importedIcons(name: string): Icons {
  return [
    `ReplaceableTextures\\CommandButtons\\BTN${name}.dds`,
    `ReplaceableTextures\\CommandButtonsDisabled\\DISBTN${name}.dds`,
  ];
}

function winName(difficulty: Difficulty, race?: Race) {
  return `Win a game on ${difficulty} difficulty${race != null ? ` as ${race}` : ""}`;
}

function win(
  id: number,
  [icon, disabledIcon]: Icons,
  difficulty: Difficulty,
  race?: Race,
  name?: string,
): Achievement {
  if (name === undefined) name = winName(difficulty, race);
  return {
    id,
    name,
    icon,
    disabledIcon,
    difficulty,
    race,
    unlocks:
      race == null
        ? DIFFICULTIES[DIFFICULTIES.indexOf(difficulty) + 1]
        : undefined,
  };
}

export const ACHIEVEMENTS: Achievement[] = [
  win(0, importedIcons("CrownNormal"), Difficulty.NORMAL),
  win(1, importedIcons("CrownHard"), Difficulty.HARD),
  win(2, importedIcons("CrownBrutal"), Difficulty.BRUTAL),
  win(3, importedIcons("CrownNightmare"), Difficulty.NIGHTMARE),
  win(
    4,
    gameIcons("Peasant"),
    Difficulty.NORMAL,
    Race.HUMAN,
    `Win a game as ${Race.HUMAN}`,
  ),
  win(5, gameIcons("TownHall"), Difficulty.HARD, Race.HUMAN),
  win(6, gameIcons("Keep"), Difficulty.BRUTAL, Race.HUMAN),
  win(7, gameIcons("Castle"), Difficulty.NIGHTMARE, Race.HUMAN),
  win(
    8,
    gameIcons("Peon"),
    Difficulty.NORMAL,
    Race.ORC,
    `Win a game as ${Race.ORC}`,
  ),
  win(9, gameIcons("GreatHall"), Difficulty.HARD, Race.ORC),
  win(10, gameIcons("Stronghold"), Difficulty.BRUTAL, Race.ORC),
  win(11, gameIcons("Fortress"), Difficulty.NIGHTMARE, Race.ORC),
  win(
    12,
    gameIcons("Acolyte"),
    Difficulty.NORMAL,
    Race.UNDEAD,
    `Win a game as ${Race.UNDEAD}`,
  ),
  win(13, gameIcons("Necropolis"), Difficulty.HARD, Race.UNDEAD),
  win(14, gameIcons("HallOfTheDead"), Difficulty.BRUTAL, Race.UNDEAD),
  win(15, gameIcons("BlackCitadel"), Difficulty.NIGHTMARE, Race.UNDEAD),
  win(
    16,
    gameIcons("Wisp"),
    Difficulty.NORMAL,
    Race.NIGHT_ELF,
    `Win a game as ${Race.NIGHT_ELF}`,
  ),
  win(17, gameIcons("TreeOfLife"), Difficulty.HARD, Race.NIGHT_ELF),
  win(18, gameIcons("TreeOfAges"), Difficulty.BRUTAL, Race.NIGHT_ELF),
  win(19, gameIcons("TreeOfEternity"), Difficulty.NIGHTMARE, Race.NIGHT_ELF),
];

export function winAchievement(
  difficulty: Difficulty,
  race?: Race,
): Achievement {
  return ACHIEVEMENTS.find(
    (achievement) =>
      achievement.difficulty === difficulty && achievement.race === race,
  );
}
