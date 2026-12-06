import { Frame } from "w3ts";
import type { AchievementSystem } from "./AchievementSystem";
import { Achievement, ACHIEVEMENTS } from "./Achievements";
import { CROWNS, MAX_BLIGHT } from "./Blight";
import { Race, RACES } from "./Race";

// The backdrop's border
const PADDING = 0.036;
const ICON_SIZE = 0.024;
const ICON_SPACING = 0.027;
// The Blight levels, in rows of 5: a row of 7 would push the window off a
// 4:3 screen's left edge
const LEVEL_COLUMNS = 5;
const LEVEL_ROWS = Math.ceil((MAX_BLIGHT + 1) / LEVEL_COLUMNS);
// The widest that fits left of the setup menu on a 4:3 screen
const WIDTH = 0.211;
// Between this window and the setup menu
const MENU_GAP = 0.008;
// From the window's top
const LEVELS_TITLE_TOP = PADDING + 0.02;
const LEVELS_TOP = PADDING + 0.036;
const SECTIONS_TOP =
  LEVELS_TOP + (LEVEL_ROWS - 1) * ICON_SPACING + ICON_SIZE + 0.012;
const LABEL_HEIGHT = 0.015;
const SECTION_HEIGHT = 0.052;
const FADED_ALPHA = 100;

interface AchievementIcon {
  achievement: Achievement;
  icon: Frame;
  // The tooltip's: held by the icon's cell, which a faded icon would fade too
  text: Frame;
}

function columnX(column: number): number {
  return PADDING + column * ICON_SPACING;
}

// The win at every Blight level with any race, then a section per race in
// the game's order with its wins at the crown levels
export class AchievementWindow {
  private readonly window: Frame;
  private readonly title: Frame;
  // By section, top to bottom
  private readonly labels: Frame[] = [];
  private readonly icons: AchievementIcon[] = [];
  private readonly achievements: AchievementSystem;

  constructor(achievements: AchievementSystem, menu: Frame) {
    this.achievements = achievements;

    const gameUi = Frame.fromOrigin(ORIGIN_FRAME_GAME_UI, 0);
    this.window = Frame.create("EscMenuBackdrop", gameUi, -1, 1);
    const height =
      SECTIONS_TOP +
      (RACES.length - 1) * SECTION_HEIGHT +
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

    this.createGroupTitle(0, "Blight levels", LEVELS_TITLE_TOP);

    for (let section = 0; section < RACES.length; section++) {
      const label = Frame.createType(
        "achievementRace",
        this.window,
        section,
        "TEXT",
        "",
      );
      label.setPoint(
        FRAMEPOINT_TOPLEFT,
        this.window,
        FRAMEPOINT_TOPLEFT,
        PADDING,
        -SECTIONS_TOP - section * SECTION_HEIGHT,
      );
      this.labels.push(label);
    }

    for (const achievement of ACHIEVEMENTS) this.createIcon(achievement);

    this.window.setVisible(false);
  }

  public setVisible(visible: boolean): void {
    this.window.setVisible(visible);
  }

  // Only touches the UI: call it with the local player
  public refresh(playerId: number, race: Race): void {
    for (let section = 0; section < RACES.length; section++) {
      this.labels[section].setText(
        RACES[section] === race
          ? `|cffffffff${race}|r`
          : `|cffc0c0c0${RACES[section]}|r`,
      );
    }

    let earnedCount = 0;
    for (const { achievement, icon, text } of this.icons) {
      const earned = this.achievements.has(playerId, achievement);
      if (earned) earnedCount++;
      const otherRace = achievement.race != null && achievement.race !== race;
      const unlocked = this.achievements.isUnlocked(
        playerId,
        achievement.blight,
      );

      icon.setTexture(
        earned ? achievement.icon : achievement.disabledIcon,
        0,
        true,
      );
      icon.setAlpha(earned || (!otherRace && unlocked) ? 255 : FADED_ALPHA);
      text.setText(
        `${earned ? "|cff20c000" : "|cffff3030"}${achievement.name}|r`,
      );
    }

    this.title.setText(
      `|cffffcc00Achievements|r  ${earnedCount}/${this.icons.length}`,
    );
  }

  // Centred over the icon columns
  private createGroupTitle(index: number, title: string, top: number): void {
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
      (columnX(0) + columnX(LEVEL_COLUMNS - 1) + ICON_SIZE) / 2,
      -top,
    );
    frame.setText(`|cffc0c0c0${title}|r`);
  }

  // A level's in the grid, a race's in its section under its crown level
  private createIcon(achievement: Achievement): void {
    let x: number, y: number;
    if (achievement.race == null) {
      x = columnX(achievement.blight % LEVEL_COLUMNS);
      y =
        -LEVELS_TOP -
        Math.floor(achievement.blight / LEVEL_COLUMNS) * ICON_SPACING;
    } else {
      const section = RACES.indexOf(achievement.race);
      x = columnX(CROWNS.findIndex((c) => c.level === achievement.blight));
      y = -SECTIONS_TOP - section * SECTION_HEIGHT - LABEL_HEIGHT;
    }

    const cell = Frame.createType(
      "achievementCell",
      this.window,
      achievement.id,
      "FRAME",
      "",
    );
    cell.setSize(ICON_SIZE, ICON_SIZE);
    cell.setPoint(FRAMEPOINT_TOPLEFT, this.window, FRAMEPOINT_TOPLEFT, x, y);

    const icon = Frame.createType(
      "achievementIcon",
      cell,
      achievement.id,
      "BACKDROP",
      "",
    );
    icon.setAllPoints(cell);

    const tooltip = Frame.create("BoxedText", cell, 0, achievement.id);
    const text = Frame.createType(
      "achievementName",
      tooltip,
      achievement.id,
      "TEXT",
      "",
    );
    text.setSize(WIDTH - 0.02, 0);
    // Above the icon's row, centred on the window so it stays on screen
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

    this.icons.push({ achievement, icon, text });
  }
}
