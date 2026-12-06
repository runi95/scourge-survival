import { Trigger } from "w3ts";
import { readFile, writeFile } from "../Utility/FileIO";
import { Achievement, ACHIEVEMENTS, winAchievement } from "./Achievements";
import { CROWNS, MAX_BLIGHT } from "./Blight";
import type { Race } from "./Race";

const FILE_NAME = "ScourgeSurvival\\Achievements.pld";
// The highest Blight level won. A file of its own, so a map from before
// Blight that saves the achievements cannot drop it
const BLIGHT_FILE_NAME = "ScourgeSurvival\\Blight.pld";
// Before achievements: the index of the hardest difficulty completed
const OLD_PROGRESS_FILE_NAME = "ScourgeSurvival\\Progress.pld";
const SYNC_PREFIX = "ssachievements";

// Ties a file to the player's name, so it cannot just be edited or copied
function checksum(text: string): number {
  let hash = 7;
  for (let i = 0; i < text.length; i++) {
    hash = (hash * 31 + text.charCodeAt(i)) % 1000003;
  }
  return hash;
}

function fileChecksum(playerName: string, bits: string): number {
  return checksum(`ScourgeSurvival|Achievements|${playerName}|${bits}`);
}

function blightChecksum(playerName: string, level: number): number {
  return checksum(`ScourgeSurvival|Blight|${playerName}|${level}`);
}

// A "1" or "0" per achievement id
function encode(earned: Set<number>): string {
  let bits = "";
  for (const achievement of ACHIEVEMENTS) {
    bits = `${bits}${earned.has(achievement.id) ? "1" : "0"}`;
  }
  return bits;
}

function decode(bits: string): Set<number> {
  const earned = new Set<number>();
  for (const achievement of ACHIEVEMENTS) {
    if (bits.charAt(achievement.id) === "1") earned.add(achievement.id);
  }
  return earned;
}

function loadBits(playerName: string): string {
  const data = readFile(FILE_NAME);
  if (data == null) return loadOldProgress(playerName);

  const [bits, checksumText] = data.split(":");
  if (bits == null || checksumText == null) return "";
  if (Number(checksumText) !== fileChecksum(playerName, bits)) return "";
  return bits;
}

// Difficulties completed before there were achievements count as won with
// any race
function loadOldProgress(playerName: string): string {
  const data = readFile(OLD_PROGRESS_FILE_NAME);
  if (data == null) return "";

  const [completedText, checksumText] = data.split(":");
  const completed = Number(completedText);
  if (completedText == null || checksumText == null) return "";
  if (completed !== Math.floor(completed)) return "";
  if (
    Number(checksumText) !==
    checksum(`ScourgeSurvival|${playerName}|${completed}`)
  )
    return "";

  const earned = new Set<number>();
  for (let i = 0; i <= completed && i < CROWNS.length; i++) {
    earned.add(winAchievement(CROWNS[i].level).id);
  }
  return encode(earned);
}

// -1 when no level has been won. Before Blight, the crowns stood for the
// difficulties, so the highest crown counts as that level won
function loadHighestWon(playerName: string, bits: string): number {
  const data = readFile(BLIGHT_FILE_NAME);
  if (data != null) {
    const [levelText, checksumText] = data.split(":");
    const level = Number(levelText);
    if (
      levelText != null &&
      checksumText != null &&
      level >= 0 &&
      level <= MAX_BLIGHT &&
      level === Math.floor(level) &&
      Number(checksumText) === blightChecksum(playerName, level)
    ) {
      return level;
    }
  }

  const earned = decode(bits);
  let highest = -1;
  for (const achievement of ACHIEVEMENTS) {
    if (earned.has(achievement.id) && achievement.blight > highest) {
      highest = achievement.blight;
    }
  }
  return highest;
}

export class AchievementSystem {
  // By player, the ids earned
  private readonly earned: Set<number>[] = [];
  // By player, the highest Blight level won; -1 for none
  private readonly highestWon: number[] = [];

  // Reads each player's files on their own machine and shares them
  public load(
    playerIds: number[],
    onLoaded: (this: void, playerId: number) => void,
  ): void {
    const syncTrig = Trigger.create();
    syncTrig.addAction(() => {
      const playerId = GetPlayerId(GetTriggerPlayer());
      const [bits, highestText] = BlzGetTriggerSyncData().split(":");
      const earned = decode(bits ?? "");
      const read = Number(highestText);
      const highest = read >= 0 && read <= MAX_BLIGHT ? Math.floor(read) : -1;
      // A save from before every level had its own achievement: the levels
      // below the highest won count as won
      for (let level = 0; level <= highest; level++) {
        earned.add(winAchievement(level).id);
      }
      this.earned[playerId] = earned;
      this.highestWon[playerId] = highest;
      onLoaded(playerId);
    });
    for (const playerId of playerIds) {
      BlzTriggerRegisterPlayerSyncEvent(
        syncTrig.handle,
        Player(playerId),
        SYNC_PREFIX,
        false,
      );
    }

    if (playerIds.indexOf(GetPlayerId(GetLocalPlayer())) !== -1) {
      const playerName = GetPlayerName(GetLocalPlayer());
      const bits = loadBits(playerName);
      const highest = loadHighestWon(playerName, bits);
      BlzSendSyncData(SYNC_PREFIX, `${bits}:${highest}`);
    }
  }

  public has(playerId: number, achievement: Achievement): boolean {
    return this.earned[playerId]?.has(achievement.id) ?? false;
  }

  // Each level won unlocks the next
  public highestUnlocked(playerId: number): number {
    return Math.min(MAX_BLIGHT, (this.highestWon[playerId] ?? -1) + 1);
  }

  public isUnlocked(playerId: number, level: number): boolean {
    return level <= this.highestUnlocked(playerId);
  }

  // A win also earns the lower levels' achievements
  public win(playerId: number, level: number, race: Race): void {
    const achievements: Achievement[] = [];
    for (let lower = 0; lower <= level; lower++) {
      achievements.push(winAchievement(lower));
    }
    for (const crown of CROWNS) {
      if (crown.level <= level) {
        achievements.push(winAchievement(crown.level, race));
      }
    }

    const earned = this.earned[playerId] ?? new Set<number>();
    this.earned[playerId] = earned;
    const newlyEarned = achievements.filter((a) => !earned.has(a.id));
    const newHighest = level > (this.highestWon[playerId] ?? -1);
    if (newlyEarned.length === 0 && !newHighest) return;

    if (newHighest) this.highestWon[playerId] = level;
    for (const achievement of newlyEarned) {
      earned.add(achievement.id);
      DisplayTextToPlayer(
        Player(playerId),
        0,
        0,
        `|cffffcc00Achievement earned:|r ${achievement.name}`,
      );
    }
    this.save(playerId);
  }

  public reset(playerId: number): void {
    this.earned[playerId] = new Set<number>();
    this.highestWon[playerId] = -1;
    this.save(playerId);
  }

  private save(playerId: number): void {
    if (GetPlayerId(GetLocalPlayer()) !== playerId) return;

    const bits = encode(this.earned[playerId]);
    const playerName = GetPlayerName(GetLocalPlayer());
    writeFile(FILE_NAME, `${bits}:${fileChecksum(playerName, bits)}`);

    const highest = this.highestWon[playerId] ?? -1;
    writeFile(
      BLIGHT_FILE_NAME,
      `${highest}:${blightChecksum(playerName, highest)}`,
    );
  }
}
