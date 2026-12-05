import { Race } from "./Race";

export interface Achievement {
  // Its place in the save file: never change or reuse one
  id: number;
  name: string;
  icon: string;
  disabledIcon: string;
  // The crown's Blight level: won at it or higher
  blight: number;
  // Undefined: won with any race
  race?: Race;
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

function winName(blight: number, race?: Race) {
  const level = blight > 0 ? ` at Blight ${blight}` : "";
  return `Win a game${level}${race != null ? ` as ${race}` : ""}`;
}

function win(
  id: number,
  [icon, disabledIcon]: Icons,
  blight: number,
  race?: Race,
): Achievement {
  return {
    id,
    name: winName(blight, race),
    icon,
    disabledIcon,
    blight,
    race,
  };
}

export const ACHIEVEMENTS: Achievement[] = [
  win(0, importedIcons("CrownNormal"), 0),
  win(1, importedIcons("CrownHard"), 4),
  win(2, importedIcons("CrownBrutal"), 8),
  win(3, importedIcons("CrownNightmare"), 12),
  win(4, gameIcons("Peasant"), 0, Race.HUMAN),
  win(5, gameIcons("TownHall"), 4, Race.HUMAN),
  win(6, gameIcons("Keep"), 8, Race.HUMAN),
  win(7, gameIcons("Castle"), 12, Race.HUMAN),
  win(8, gameIcons("Peon"), 0, Race.ORC),
  win(9, gameIcons("GreatHall"), 4, Race.ORC),
  win(10, gameIcons("Stronghold"), 8, Race.ORC),
  win(11, gameIcons("Fortress"), 12, Race.ORC),
  win(12, gameIcons("Acolyte"), 0, Race.UNDEAD),
  win(13, gameIcons("Necropolis"), 4, Race.UNDEAD),
  win(14, gameIcons("HallOfTheDead"), 8, Race.UNDEAD),
  win(15, gameIcons("BlackCitadel"), 12, Race.UNDEAD),
  win(16, gameIcons("Wisp"), 0, Race.NIGHT_ELF),
  win(17, gameIcons("TreeOfLife"), 4, Race.NIGHT_ELF),
  win(18, gameIcons("TreeOfAges"), 8, Race.NIGHT_ELF),
  win(19, gameIcons("TreeOfEternity"), 12, Race.NIGHT_ELF),
];

export function winAchievement(blight: number, race?: Race): Achievement {
  return ACHIEVEMENTS.find(
    (achievement) => achievement.blight === blight && achievement.race === race,
  );
}
