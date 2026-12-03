import { Trigger } from "w3ts";
import { readFile, writeFile } from "../Utility/FileIO";
import { Achievement, ACHIEVEMENTS, winAchievement } from "./Achievements";
import { Difficulty, DIFFICULTIES } from "./Difficulty";
import type { Race } from "./Race";

const FILE_NAME = "ScourgeSurvival\\Achievements.pld";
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
  for (let i = 0; i <= completed && i < DIFFICULTIES.length; i++) {
    earned.add(winAchievement(DIFFICULTIES[i]).id);
  }
  return encode(earned);
}

export class AchievementSystem {
  // By player, the ids earned
  private readonly earned: Set<number>[] = [];

  // Reads each player's file on their own machine and shares it
  public load(
    playerIds: number[],
    onLoaded: (this: void, playerId: number) => void,
  ): void {
    const syncTrig = Trigger.create();
    syncTrig.addAction(() => {
      const playerId = GetPlayerId(GetTriggerPlayer());
      this.earned[playerId] = decode(BlzGetTriggerSyncData());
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
      BlzSendSyncData(SYNC_PREFIX, loadBits(GetPlayerName(GetLocalPlayer())));
    }
  }

  public has(playerId: number, achievement: Achievement): boolean {
    return this.earned[playerId]?.has(achievement.id) ?? false;
  }

  public isUnlocked(playerId: number, difficulty: Difficulty): boolean {
    return (
      difficulty === DIFFICULTIES[0] ||
      ACHIEVEMENTS.some(
        (achievement) =>
          achievement.unlocks === difficulty && this.has(playerId, achievement),
      )
    );
  }

  // A win also earns the easier difficulties' achievements
  public win(playerId: number, difficulty: Difficulty, race: Race): void {
    const won = DIFFICULTIES.slice(0, DIFFICULTIES.indexOf(difficulty) + 1);
    const achievements = [
      ...won.map((d) => winAchievement(d)),
      ...won.map((d) => winAchievement(d, race)),
    ];

    const earned = this.earned[playerId] ?? new Set<number>();
    this.earned[playerId] = earned;
    const newlyEarned = achievements.filter((a) => !earned.has(a.id));
    if (newlyEarned.length === 0) return;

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
    this.save(playerId);
  }

  private save(playerId: number): void {
    if (GetPlayerId(GetLocalPlayer()) !== playerId) return;

    const bits = encode(this.earned[playerId]);
    const playerName = GetPlayerName(GetLocalPlayer());
    writeFile(FILE_NAME, `${bits}:${fileChecksum(playerName, bits)}`);
  }
}
