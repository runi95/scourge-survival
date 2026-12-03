// The game runs preload files as JASS: the data escapes Preload's string into
// an ability tooltip. Local to one player: sync reads before using them
const ABILITY_ID = FourCC("Amls");

export function writeFile(fileName: string, data: string): void {
  PreloadGenClear();
  PreloadGenStart();
  Preload(`")\ncall BlzSetAbilityTooltip(${ABILITY_ID}, "${data}", 0)\n//`);
  PreloadGenEnd(fileName);
}

const NO_FILE = "ScourgeSurvival|NoFile";

export function readFile(fileName: string): string | undefined {
  const original = BlzGetAbilityTooltip(ABILITY_ID, 0);
  BlzSetAbilityTooltip(ABILITY_ID, NO_FILE, 0);
  Preloader(fileName);
  const data = BlzGetAbilityTooltip(ABILITY_ID, 0);
  BlzSetAbilityTooltip(ABILITY_ID, original, 0);
  return data === NO_FILE ? undefined : data;
}
