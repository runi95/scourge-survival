import { Race } from "./Race";

export interface Achievement {
  // Its place in the save file: never change or reuse one
  id: number;
  name: string;
  icon: string;
  disabledIcon: string;
  // Won at this Blight level or higher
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

const levelIcons = (level: number) => importedIcons(`CrownBlight${level}`);

// In id order, which is the save file's: a win at every Blight level with any
// race, and at the crown levels (CROWNS) with each race. The levels between
// the crowns came later, so their ids follow the races'
export const ACHIEVEMENTS: Achievement[] = [
  win(0, levelIcons(0), 0),
  win(1, levelIcons(4), 4),
  win(2, levelIcons(8), 8),
  win(3, levelIcons(12), 12),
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
  win(20, levelIcons(1), 1),
  win(21, levelIcons(2), 2),
  win(22, levelIcons(3), 3),
  win(23, levelIcons(5), 5),
  win(24, levelIcons(6), 6),
  win(25, levelIcons(7), 7),
  win(26, levelIcons(9), 9),
  win(27, levelIcons(10), 10),
  win(28, levelIcons(11), 11),
];

export function winAchievement(blight: number, race?: Race): Achievement {
  return ACHIEVEMENTS.find(
    (achievement) => achievement.blight === blight && achievement.race === race,
  );
}
