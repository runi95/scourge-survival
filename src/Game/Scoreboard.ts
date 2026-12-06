import { Frame, Timer } from "w3ts";
import { GameMap } from "./GameMap";
import { BLIGHT_LEVELS, blightText } from "./Blight";
import {
  planCreepUpgrades,
  type CreepUpgradePlan,
  type ShownCreepUpgrade,
} from "./CreepUpgrades/CreepUpgradePlan";
import { TimerUtils } from "../Utility/TimerUtils";

// The game lays out multiboard rows 0.013 high and 0.001 apart
const ROW_HEIGHT = 0.014;
const ICON_SPACING = 0.0175;
// Player, hero, Blight, wave, weapons; in all wide enough for an upgrade
// icon column per wave. A row's items start 0.001 in and 0.001 apart
const COLUMN_WIDTHS = [0.1, 0.08, 0.045, 0.085, 0.09];
const WEAPON_COLUMN = 4;
const WEAPON_SLOTS = 6;
const WEAPON_ICON_SIZE = 0.012;
const WEAPON_SPACING = 0.0145;
const UPGRADE_ROWS = 4;
// Two rolled and a boss wave's bonus
const MAX_WAVE_UPGRADES = 3;
// The red X over an upgrade the player's Blight level leaves out, in the
// game's font
const CROSS = "|cffb03a3aX|r";
const CROSS_SCALE = 1.5;
const CROSS_ALPHA = 190;
const GOLD = "|cffffcc00";
const GREY = "|cff808080";

export class Scoreboard {
  // By wave, then upgrade: the local player's own; while they pick in the
  // setup menu, those of the Blight level they are looking at
  private readonly upgradeFrames: Frame[][] = [];
  private readonly textFrames: Frame[][] = [];
  private readonly crossFrames: Frame[][] = [];
  private previewBlight: number | undefined;
  private shownPlan: CreepUpgradePlan | undefined;
  // The local player's latest wave, whose upgrades and earlier ones are in
  private unlockedWave = 0;
  // By player row, then weapon slot
  private readonly weaponFrames: Frame[][] = [];
  private readonly weaponTextFrames: Frame[][] = [];
  private multiBoard: multiboard;

  constructor() {
    const t: Timer = TimerUtils.newTimer();
    t.start(1, false, () => {
      TimerUtils.releaseTimer(t);
      this.create();
    });
  }

  private create(): void {
    const players = GameMap.ONLINE_PLAYER_ID_LIST;
    // Header, a row per player, the upgrades' label, then their icons
    const upgradeLabelRow = 1 + players.length;
    const rows = upgradeLabelRow + 1 + UPGRADE_ROWS;

    this.multiBoard = CreateMultiboard();
    MultiboardSetTitleText(this.multiBoard, "Scourge Survival");
    MultiboardSetRowCount(this.multiBoard, rows);
    MultiboardSetColumnCount(this.multiBoard, COLUMN_WIDTHS.length);
    MultiboardSetItemsStyle(this.multiBoard, true, false);
    for (let row = 0; row < rows; row++) {
      for (let col = 0; col < COLUMN_WIDTHS.length; col++) {
        const item = MultiboardGetItem(this.multiBoard, row, col);
        MultiboardSetItemWidth(item, COLUMN_WIDTHS[col]);
        MultiboardReleaseItem(item);
      }
    }
    this.setText(0, 0, `${GOLD}Player|r`);
    this.setText(0, 1, `${GOLD}Hero|r`);
    this.setText(0, 2, `${GOLD}Blight|r`);
    this.setText(0, 3, `${GOLD}Wave|r`);
    this.setText(0, 4, `${GOLD}Weapons|r`);
    this.setText(upgradeLabelRow, 0, `${GOLD}Scourge Upgrades|r`);
    MultiboardMinimize(this.multiBoard, true);
    MultiboardDisplay(this.multiBoard, true);

    const multiboardContainerFrame = Frame.fromName("Multiboard", 0).getChild(
      4,
    );
    let weaponX = 0.001;
    for (let col = 0; col < WEAPON_COLUMN; col++) {
      weaponX += COLUMN_WIDTHS[col] + 0.001;
    }
    for (let k = 0; k < players.length; k++) {
      const icons: Frame[] = [];
      const texts: Frame[] = [];
      for (let slot = 0; slot < WEAPON_SLOTS; slot++) {
        const [icon, text] = this.createIcon(multiboardContainerFrame);
        icon.setSize(WEAPON_ICON_SIZE, WEAPON_ICON_SIZE);
        icon.setPoint(
          FRAMEPOINT_TOPLEFT,
          multiboardContainerFrame,
          FRAMEPOINT_TOPLEFT,
          weaponX + slot * WEAPON_SPACING,
          -0.0045 - (1 + k) * ROW_HEIGHT,
        );
        icon.visible = false;
        icons.push(icon);
        texts.push(text);
      }
      this.weaponFrames.push(icons);
      this.weaponTextFrames.push(texts);
    }
    this.refresh();
    TimerUtils.newTimer().start(0.5, true, () => this.refresh());

    const xOffset = 0.011;
    const yOffset = -0.005 - (upgradeLabelRow + 1) * ROW_HEIGHT;
    for (let x = 0; x < GameMap.WAVES.length; x++) {
      const waveUpgradeFrames: Frame[] = [];
      const waveTextFrames: Frame[] = [];
      const waveCrossFrames: Frame[] = [];
      for (let y = 0; y < MAX_WAVE_UPGRADES; y++) {
        const [upgradeFrame, textFrame, crossFrame] = this.createIcon(
          multiboardContainerFrame,
          true,
        );
        upgradeFrame.setSize(0.013125, 0.013125);
        upgradeFrame.setPoint(
          FRAMEPOINT_TOPLEFT,
          multiboardContainerFrame,
          FRAMEPOINT_TOPLEFT,
          xOffset + x * ICON_SPACING,
          yOffset - y * ICON_SPACING,
        );
        upgradeFrame.visible = false;
        waveUpgradeFrames.push(upgradeFrame);
        waveTextFrames.push(textFrame);
        waveCrossFrames.push(crossFrame);
      }

      this.upgradeFrames.push(waveUpgradeFrames);
      this.textFrames.push(waveTextFrames);
      this.crossFrames.push(waveCrossFrames);
    }
    this.refreshCreepUpgrades();
  }

  // Only touches the local player's UI
  private refreshCreepUpgrades(): void {
    const plan =
      GameMap.PLAYER_CREEP_UPGRADES[GetPlayerId(GetLocalPlayer())] ??
      (this.previewBlight != null
        ? planCreepUpgrades(this.previewBlight)
        : undefined);
    if (plan == null || this.upgradeFrames.length === 0) return;
    this.shownPlan = plan;

    for (let x = 0; x < this.upgradeFrames.length; x++) {
      for (let y = 0; y < MAX_WAVE_UPGRADES; y++) {
        const waveUpgrade = plan.shown[x][y];
        const frame = this.upgradeFrames[x][y];
        frame.visible = waveUpgrade != null;
        if (waveUpgrade == null) continue;

        const { upgrade, missed } = waveUpgrade;
        const unlocked = x <= this.unlockedWave && missed == null;
        this.crossFrames[x][y].visible = missed != null;
        frame.setTexture(
          unlocked
            ? upgrade.icon
            : upgrade.icon.replace(
                "CommandButtons/",
                "CommandButtonsDisabled/DIS",
              ),
          0,
          true,
        );
        this.textFrames[x][y].setText(this.upgradeText(waveUpgrade, x));
      }
    }
  }

  private upgradeText(
    { upgrade, level, missed }: ShownCreepUpgrade,
    wave: number,
  ) {
    let note = "";
    if (missed != null) {
      note = `${GREY}Only from|r ${blightText(missed)}${GREY} up (${BLIGHT_LEVELS[missed].name})|r|n`;
    } else if (wave > this.unlockedWave) {
      note = `${GREY}(Unlocks after wave ${wave})|r|n`;
    }
    return `${upgrade.name} (${level})|n|n${note}${upgrade.description(level)}`;
  }

  private refresh(): void {
    const chosen = GameMap.PLAYER_CREEP_UPGRADES[GetPlayerId(GetLocalPlayer())];
    if (chosen != null && chosen !== this.shownPlan) {
      this.refreshCreepUpgrades();
    }
    const players = GameMap.ONLINE_PLAYER_ID_LIST;
    for (let k = 0; k < players.length; k++) {
      const playerId = players[k];
      const row = 1 + k;
      const online = GameMap.IS_PLAYER_ID_ONLINE[playerId];
      this.setText(row, 0, GameMap.coloredName(playerId));

      const hero = GameMap.PLAYER_HEROES[playerId];
      const item = MultiboardGetItem(this.multiBoard, row, 1);
      MultiboardSetItemStyle(item, true, hero != null);
      if (hero != null) MultiboardSetItemIcon(item, hero.icon);
      MultiboardSetItemValue(
        item,
        hero != null ? hero.name : `${GREY}Choosing...|r`,
      );
      MultiboardReleaseItem(item);

      const blight = GameMap.PLAYER_BLIGHT[playerId];
      this.setText(
        row,
        2,
        blight != null
          ? `|c${BLIGHT_LEVELS[blight].color}${blight}|r`
          : `${GREY}-|r`,
      );

      let wave = `${GameMap.PLAYER_WAVES[playerId]}`;
      if (!online) wave = `${GREY}Left|r`;
      else if (GameMap.IS_PLAYER_VICTORIOUS[playerId]) wave = `${GOLD}Won|r`;
      else if (GameMap.IS_PLAYER_DEFEATED[playerId])
        wave = `${GREY}${wave} (defeated)|r`;
      else if (hero == null) wave = `${GREY}-|r`;
      this.setText(row, 3, wave);

      const vehicleUnit = GameMap.PLAYER_VEHICLES[playerId].unit;
      for (let slot = 0; slot < WEAPON_SLOTS; slot++) {
        const weapon =
          vehicleUnit != null
            ? UnitItemInSlot(vehicleUnit.handle, slot)
            : undefined;
        const icon = this.weaponFrames[k][slot];
        icon.visible = weapon != null;
        if (weapon == null) continue;
        icon.setTexture(BlzGetItemIconPath(weapon), 0, true);
        this.weaponTextFrames[k][slot].setText(
          `${GetItemName(weapon)}|n|n${BlzGetItemExtendedTooltip(weapon)}`,
        );
      }
    }
  }

  // An icon with a tooltip, and with crossed a red X over it (hidden), under
  // the frame that catches the mouse
  private createIcon(parent: Frame, crossed = false): [Frame, Frame, Frame] {
    const icon = Frame.createType("iconFrame", parent, 0, "BACKDROP", "");
    let cross: Frame | undefined;
    if (crossed) {
      cross = Frame.createType("upgradeCross", icon, 0, "TEXT", "");
      // A scale multiplies the frame's point offsets too: this has none
      cross.setScale(CROSS_SCALE);
      cross.setPoint(FRAMEPOINT_CENTER, icon, FRAMEPOINT_CENTER, 0, 0);
      BlzFrameSetTextAlignment(
        cross.handle,
        TEXT_JUSTIFY_MIDDLE,
        TEXT_JUSTIFY_CENTER,
      );
      cross.setText(CROSS);
      cross.setAlpha(CROSS_ALPHA);
      cross.visible = false;
    }
    const hover = Frame.createType("UpgradeHoverFrame", icon, 0, "FRAME", "");
    hover.setAllPoints(icon);
    const tooltip = Frame.create("BoxedText", icon, 0, 0);
    const text = Frame.createType("textFrame", tooltip, 0, "TEXT", "");
    text.setSize(0.25, 0);
    tooltip.setPoint(
      FRAMEPOINT_BOTTOMLEFT,
      text,
      FRAMEPOINT_BOTTOMLEFT,
      -0.01,
      -0.01,
    );
    tooltip.setPoint(
      FRAMEPOINT_TOPRIGHT,
      text,
      FRAMEPOINT_TOPRIGHT,
      0.01,
      0.01,
    );
    hover.setTooltip(tooltip);
    text.setPoint(FRAMEPOINT_BOTTOMRIGHT, icon, FRAMEPOINT_TOP, 0, 0.01);
    return [icon, text, cross];
  }

  private setText(row: number, col: number, text: string): void {
    const item = MultiboardGetItem(this.multiBoard, row, col);
    MultiboardSetItemValue(item, text);
    MultiboardReleaseItem(item);
  }

  // The Blight level a player is looking at in the setup menu
  public previewCreepUpgrades(playerId: number, blight: number) {
    if (GetPlayerId(GetLocalPlayer()) !== playerId) return;

    this.previewBlight = blight;
    this.refreshCreepUpgrades();
  }

  public unlockWaveUpgrade(playerId: number, waveIndex: number) {
    if (GetPlayerId(GetLocalPlayer()) !== playerId) return;

    this.unlockedWave = waveIndex;
    this.refreshCreepUpgrades();
  }
}
