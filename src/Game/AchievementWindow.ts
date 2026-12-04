import { Frame } from "w3ts";
import type { AchievementSystem } from "./AchievementSystem";
import { Achievement, ACHIEVEMENTS } from "./Achievements";
import { DIFFICULTIES, DIFFICULTY_SETUPS } from "./Difficulty";
import { Race, RACES } from "./Race";

// The backdrop's border
const PADDING = 0.036;
const ICON_SIZE = 0.024;
const ICON_SPACING = 0.027;
// Between this game's columns and the other races'
const GROUP_GAP = 0.007;
const COLUMNS = 1 + RACES.length;
const WIDTH =
  2 * PADDING + (COLUMNS - 1) * ICON_SPACING + ICON_SIZE + GROUP_GAP;
// Between this window and the setup menu
const MENU_GAP = 0.008;
const GROUP_TITLE_TOP = PADDING + 0.02;
const SECTIONS_TOP = PADDING + 0.04;
const LABEL_HEIGHT = 0.015;
const SECTION_HEIGHT = 0.052;
const FADED_ALPHA = 100;

interface AchievementIcon {
  achievement: Achievement;
  // Holds the icon and the tooltip, which a faded icon would fade too
  cell: Frame;
  icon: Frame;
  text: Frame;
  // From the window's top
  y: number;
}

function columnX(column: number): number {
  return PADDING + column * ICON_SPACING + (column >= 2 ? GROUP_GAP : 0);
}

// A section per difficulty. Its first columns are what this game can earn:
// the win with any race and with the player's race; the other races follow
export class AchievementWindow {
  private readonly window: Frame;
  private readonly title: Frame;
  private readonly labels: Frame[] = [];
  private readonly icons: AchievementIcon[] = [];
  private readonly achievements: AchievementSystem;

  constructor(achievements: AchievementSystem, menu: Frame) {
    this.achievements = achievements;

    const gameUi = Frame.fromOrigin(ORIGIN_FRAME_GAME_UI, 0);
    this.window = Frame.create("EscMenuBackdrop", gameUi, -1, 1);
    const height =
      SECTIONS_TOP +
      (DIFFICULTIES.length - 1) * SECTION_HEIGHT +
      LABEL_HEIGHT +
      ICON_SIZE +
      PADDING;
    this.window.setSize(WIDTH, height);
    this.window.setPoint(FRAMEPOINT_RIGHT, menu, FRAMEPOINT_LEFT, -MENU_GAP, 0);

    this.title = Frame.createType(
      "achievementTitle",
      this.window,
      0,
      "TEXT",
      "",
    );
    this.title.setPoint(
      FRAMEPOINT_TOP,
      this.window,
      FRAMEPOINT_TOP,
      0,
      -PADDING - 0.004,
    );

    this.createGroupTitle(0, "This game", 0, 1);
    this.createGroupTitle(1, "Other races", 2, COLUMNS - 1);

    for (let row = 0; row < DIFFICULTIES.length; row++) {
      const difficulty = DIFFICULTIES[row];
      const top = SECTIONS_TOP + row * SECTION_HEIGHT;

      const label = Frame.createType(
        "achievementDifficulty",
        this.window,
        row,
        "TEXT",
        "",
      );
      label.setPoint(
        FRAMEPOINT_TOPLEFT,
        this.window,
        FRAMEPOINT_TOPLEFT,
        PADDING,
        -top,
      );
      this.labels.push(label);

      for (const achievement of ACHIEVEMENTS) {
        if (achievement.difficulty !== difficulty) continue;
        this.createIcon(achievement, -top - LABEL_HEIGHT);
      }
    }

    this.window.setVisible(false);
  }

  public setVisible(visible: boolean): void {
    this.window.setVisible(visible);
  }

  // Only touches the UI: call it with the local player
  public refresh(playerId: number, race: Race): void {
    const order = [race, ...RACES.filter((r) => r !== race)];

    for (let row = 0; row < DIFFICULTIES.length; row++) {
      const difficulty = DIFFICULTIES[row];
      const unlocked = this.achievements.isUnlocked(playerId, difficulty);
      this.labels[row].setText(
        `|c${DIFFICULTY_SETUPS[difficulty].color}${difficulty}|r${unlocked ? "" : " |cff808080(locked)|r"}`,
      );
    }

    let earnedCount = 0;
    for (const { achievement, cell, icon, text, y } of this.icons) {
      const earned = this.achievements.has(playerId, achievement);
      if (earned) earnedCount++;
      const otherRace = achievement.race != null && achievement.race !== race;
      const unlocked = this.achievements.isUnlocked(
        playerId,
        achievement.difficulty,
      );

      const column =
        achievement.race == null ? 0 : 1 + order.indexOf(achievement.race);
      cell.clearPoints();
      cell.setPoint(
        FRAMEPOINT_TOPLEFT,
        this.window,
        FRAMEPOINT_TOPLEFT,
        columnX(column),
        y,
      );
      icon.setTexture(
        earned ? achievement.icon : achievement.disabledIcon,
        0,
        true,
      );
      icon.setAlpha(earned || (!otherRace && unlocked) ? 255 : FADED_ALPHA);

      const title = `${earned ? "|cff20c000" : "|cffff3030"}${achievement.name}|r`;
      const lines: string[] = [];
      if (achievement.unlocks != null) {
        lines.push(
          `${earned ? "|cffffffff" : "|cff808080"}- Unlocks ${achievement.unlocks} difficulty|r`,
        );
      }
      text.setText(
        lines.length > 0 ? `${title}|n|n${lines.join("|n")}` : title,
      );
    }

    this.title.setText(
      `|cffffcc00Achievements|r  ${earnedCount}/${this.icons.length}`,
    );
  }

  private createGroupTitle(
    index: number,
    title: string,
    firstColumn: number,
    lastColumn: number,
  ): void {
    const frame = Frame.createType(
      "achievementGroup",
      this.window,
      index,
      "TEXT",
      "",
    );
    frame.setPoint(
      FRAMEPOINT_TOP,
      this.window,
      FRAMEPOINT_TOPLEFT,
      (columnX(firstColumn) + columnX(lastColumn) + ICON_SIZE) / 2,
      -GROUP_TITLE_TOP,
    );
    frame.setText(`|cffc0c0c0${title}|r`);
  }

  // Placed by refresh, which knows the player's race
  private createIcon(achievement: Achievement, y: number): void {
    const cell = Frame.createType(
      "achievementCell",
      this.window,
      achievement.id,
      "FRAME",
      "",
    );
    cell.setSize(ICON_SIZE, ICON_SIZE);

    const icon = Frame.createType(
      "achievementIcon",
      cell,
      achievement.id,
      "BACKDROP",
      "",
    );
    icon.setAllPoints(cell);

    // Above the icon's row, centred on the window so it stays on screen
    const tooltip = Frame.create("BoxedText", cell, 0, achievement.id);
    const text = Frame.createType(
      "achievementName",
      tooltip,
      achievement.id,
      "TEXT",
      "",
    );
    text.setSize(WIDTH - 0.02, 0);
    text.setPoint(
      FRAMEPOINT_BOTTOM,
      this.window,
      FRAMEPOINT_TOPLEFT,
      WIDTH / 2,
      y + 0.012,
    );
    BlzFrameSetTextAlignment(
      text.handle,
      TEXT_JUSTIFY_MIDDLE,
      TEXT_JUSTIFY_CENTER,
    );
    tooltip.setPoint(
      FRAMEPOINT_BOTTOMLEFT,
      text,
      FRAMEPOINT_BOTTOMLEFT,
      -0.008,
      -0.008,
    );
    tooltip.setPoint(
      FRAMEPOINT_TOPRIGHT,
      text,
      FRAMEPOINT_TOPRIGHT,
      0.008,
      0.008,
    );
    cell.setTooltip(tooltip);

    this.icons.push({ achievement, cell, icon, text, y });
  }
}
