import { Frame, MapPlayer, Trigger } from "w3ts";
import { GameMap } from "./GameMap";
import {
  BLIGHT_LEVELS,
  BlightRule,
  blightText,
  hasRule,
  MAX_BLIGHT,
} from "./Blight";
import { MAX_HERO_ABILITIES, MAX_HEROES, RACE_SETUPS } from "./Race";
import type { AchievementSystem } from "./AchievementSystem";
import { AchievementWindow } from "./AchievementWindow";
import { planCreepUpgrades } from "./CreepUpgrades/CreepUpgradePlan";

const HERO_ICON_SIZE = 0.04;
const HERO_SPACING = 0.06;
// The selected hero's abilities, in a row under the heroes and their title
const ABILITY_TITLE_TOP = 0.126;
const ABILITY_ICON_SIZE = 0.024;
const ABILITY_SPACING = 0.029;
const ABILITY_TOP = 0.142;
// The Blight picker's arrow buttons, either side of the level, with the
// title above and the description below them
const ARROW_SIZE = 0.035;
const ARROW_X = 0.075;
// Between the arrows and the Start button: a description's three lines
const DESCRIPTION_ROOM = 0.06;

export class GameSetupSystem {
  private readonly menu: Frame;
  private readonly heroIcons: Frame[] = [];
  private readonly heroNames: Frame[] = [];
  private readonly heroHighlight: Frame;
  // Each holds an icon and its tooltip
  private readonly abilityCells: Frame[] = [];
  private readonly abilityIcons: Frame[] = [];
  private readonly abilityTexts: Frame[] = [];
  private readonly raceTitle: Frame;
  private randomHeroes = false;
  private readonly previousButton: Frame;
  private readonly nextButton: Frame;
  private readonly levelLabel: Frame;
  private readonly description: Frame;
  private readonly achievementWindow: AchievementWindow;
  private readonly waiting = new Set<number>();
  // Their achievements have arrived
  private readonly loaded = new Set<number>();
  // Index into the player's race's heroes
  private readonly heroes: number[] = [];
  // The Blight level each player has picked
  private readonly levels: number[] = [];
  private readonly achievements: AchievementSystem;
  private readonly onChosen: (
    this: void,
    playerId: number,
    heroIndex: number,
  ) => void;

  constructor(
    achievements: AchievementSystem,
    onChosen: (this: void, playerId: number, heroIndex: number) => void,
  ) {
    this.achievements = achievements;
    this.onChosen = onChosen;

    const gameUi = Frame.fromOrigin(ORIGIN_FRAME_GAME_UI, 0);
    this.menu = Frame.create("EscMenuBackdrop", gameUi, -1, 0);
    this.menu.setSize(0.36, 0.415);
    this.menu.setAbsPoint(FRAMEPOINT_CENTER, 0.4, 0.35);

    // Clear of the race borders, which reach 0.031 in. A scale multiplies
    // the frame's point offsets too
    this.raceTitle = Frame.createType(
      "raceTitleFrame",
      this.menu,
      0,
      "TEXT",
      "",
    );
    this.raceTitle.setScale(1.6);
    this.raceTitle.setPoint(
      FRAMEPOINT_TOP,
      this.menu,
      FRAMEPOINT_TOP,
      0,
      -0.036 / 1.6,
    );

    for (let i = 0; i < MAX_HEROES; i++) {
      // A copy for the click: TSTL loops share one i
      const heroIndex = i;
      const icon = Frame.createType("heroIcon", this.menu, i, "BACKDROP", "");
      icon.setSize(HERO_ICON_SIZE, HERO_ICON_SIZE);
      this.heroIcons.push(icon);

      const name = Frame.createType("heroName", icon, i, "TEXT", "");
      name.setPoint(FRAMEPOINT_TOP, icon, FRAMEPOINT_BOTTOM, 0, -0.004);
      this.heroNames.push(name);

      const button = Frame.createType("heroButton", icon, i, "BUTTON", "");
      button.setAllPoints(icon);
      const trig = Trigger.create();
      trig.addAction(() => {
        button.setEnabled(false);
        button.setEnabled(true);
        this.pickHero(MapPlayer.fromEvent().id, heroIndex);
      });
      trig.triggerRegisterFrameEvent(button, FRAMEEVENT_CONTROL_CLICK);
    }

    // A sprite draws from its bottom left corner
    this.heroHighlight = Frame.createType(
      "heroHighlight",
      this.menu,
      0,
      "SPRITE",
      "",
    );
    this.heroHighlight.setSize(HERO_ICON_SIZE, HERO_ICON_SIZE);
    this.heroHighlight.setModel("UI/Feedback/Autocast/UI-ModalButtonOn.mdx", 0);

    const abilityTitle = Frame.createType(
      "heroAbilityTitle",
      this.menu,
      0,
      "TEXT",
      "",
    );
    abilityTitle.setPoint(
      FRAMEPOINT_TOP,
      this.menu,
      FRAMEPOINT_TOP,
      0,
      -ABILITY_TITLE_TOP,
    );
    abilityTitle.setText("|cffffcc00Abilities:|r");
    for (let i = 0; i < MAX_HERO_ABILITIES; i++) {
      this.createAbilityIcon(i);
    }

    const startButton = Frame.create("ScriptDialogButton", this.menu, 0, 2);
    startButton.setSize(0.12, 0.035);
    startButton.setPoint(
      FRAMEPOINT_BOTTOM,
      this.menu,
      FRAMEPOINT_BOTTOM,
      0,
      0.03,
    );
    startButton.setText("Start");
    const startTrig = Trigger.create();
    startTrig.addAction(() => {
      startButton.setEnabled(false);
      startButton.setEnabled(true);
      const playerId = MapPlayer.fromEvent().id;
      this.choose(playerId, this.levels[playerId] ?? 0);
    });
    startTrig.triggerRegisterFrameEvent(startButton, FRAMEEVENT_CONTROL_CLICK);

    this.previousButton = this.createArrow(0, "<", -1, startButton);
    this.nextButton = this.createArrow(1, ">", 1, startButton);

    this.levelLabel = Frame.createType(
      "blightLevelFrame",
      this.menu,
      0,
      "TEXT",
      "",
    );
    // A scale multiplies the frame's point offsets too: these have none
    this.levelLabel.setScale(1.5);
    this.levelLabel.setPoint(
      FRAMEPOINT_LEFT,
      this.previousButton,
      FRAMEPOINT_RIGHT,
      0,
      0,
    );
    this.levelLabel.setPoint(
      FRAMEPOINT_RIGHT,
      this.nextButton,
      FRAMEPOINT_LEFT,
      0,
      0,
    );
    BlzFrameSetTextAlignment(
      this.levelLabel.handle,
      TEXT_JUSTIFY_MIDDLE,
      TEXT_JUSTIFY_CENTER,
    );

    this.description = Frame.createType(
      "blightDescriptionFrame",
      this.menu,
      0,
      "TEXT",
      "",
    );
    this.description.setSize(0.28, 0);
    this.description.setPoint(
      FRAMEPOINT_TOP,
      startButton,
      FRAMEPOINT_TOP,
      0,
      DESCRIPTION_ROOM - 0.012,
    );
    BlzFrameSetTextAlignment(
      this.description.handle,
      TEXT_JUSTIFY_TOP,
      TEXT_JUSTIFY_CENTER,
    );

    const blightTitle = Frame.createType(
      "blightTitleFrame",
      this.menu,
      0,
      "TEXT",
      "",
    );
    blightTitle.setPoint(
      FRAMEPOINT_BOTTOM,
      startButton,
      FRAMEPOINT_TOP,
      0,
      DESCRIPTION_ROOM + ARROW_SIZE + 0.01,
    );
    blightTitle.setText("|cffffcc00Blight level|r");

    this.achievementWindow = new AchievementWindow(achievements, this.menu);
    this.refreshBlight();
    this.menu.setVisible(false);
  }

  // Once the online players are known
  public show(): void {
    this.achievements.load(GameMap.ONLINE_PLAYER_ID_LIST, (playerId) => {
      this.loaded.add(playerId);
      this.levels[playerId] = this.achievements.highestUnlocked(playerId);
      if (GetPlayerId(GetLocalPlayer()) === playerId) this.showMenu();
    });

    this.randomHeroes = IsMapFlagSet(MAP_RANDOM_HERO);

    for (const playerId of GameMap.ONLINE_PLAYER_ID_LIST) {
      this.waiting.add(playerId);
      this.levels[playerId] = this.achievements.highestUnlocked(playerId);
      this.heroes[playerId] = this.randomHeroes
        ? GetRandomInt(0, this.heroSetups(playerId).length - 1)
        : 0;
    }

    this.showMenu();
  }

  public choose(playerId: number, level: number, force = false): void {
    if (!this.waiting.has(playerId)) return;
    if (!force && !this.achievements.isUnlocked(playerId, level)) return;
    this.waiting.delete(playerId);

    GameMap.PLAYER_BLIGHT[playerId] = level;
    const plan = planCreepUpgrades(playerId);
    GameMap.PLAYER_CREEP_UPGRADES[playerId] = plan;
    const scourge = MapPlayer.fromIndex(playerId + 9);
    for (const { upgrade, level: upgradeLevel } of plan.start) {
      upgrade.apply(scourge, upgradeLevel);
    }
    if (hasRule(playerId, BlightRule.EMPTY_COFFERS)) {
      SetPlayerState(Player(playerId), PLAYER_STATE_RESOURCE_GOLD, 300);
    }

    if (GetPlayerId(GetLocalPlayer()) === playerId) {
      this.menu.setVisible(false);
      this.achievementWindow.setVisible(false);
    }
    const hero = this.heroSetups(playerId)[this.heroes[playerId]];
    print(
      `${GameMap.coloredName(playerId)} ${this.randomHeroes ? "got" : "chose"} the ${hero.name} on ${blightText(level)}.`,
    );
    this.onChosen(playerId, this.heroes[playerId]);
  }

  public complete(playerId: number): void {
    const level = GameMap.PLAYER_BLIGHT[playerId];
    if (level == null) return;

    print(
      `${GameMap.coloredName(playerId)} has survived every wave on ${blightText(level)}!`,
    );

    const unlocksNext =
      level < MAX_BLIGHT && !this.achievements.isUnlocked(playerId, level + 1);
    this.achievements.win(playerId, level, GameMap.PLAYER_RACES[playerId]);
    if (unlocksNext && this.achievements.isUnlocked(playerId, level + 1)) {
      DisplayTextToPlayer(
        Player(playerId),
        0,
        0,
        `Unlocked ${blightText(level + 1)} for your next game.`,
      );
    }
  }

  public resetProgress(playerId: number): void {
    this.achievements.reset(playerId);
    this.levels[playerId] = this.achievements.highestUnlocked(playerId);
    if (GetPlayerId(GetLocalPlayer()) !== playerId) return;

    this.refreshBlight();
    DisplayTextToPlayer(GetLocalPlayer(), 0, 0, "Achievements reset.");
  }

  private createArrow(
    context: number,
    text: string,
    step: number,
    startButton: Frame,
  ): Frame {
    const button = Frame.create("ScriptDialogButton", this.menu, 0, context);
    button.setSize(ARROW_SIZE, ARROW_SIZE);
    button.setPoint(
      FRAMEPOINT_BOTTOM,
      startButton,
      FRAMEPOINT_TOP,
      step * ARROW_X,
      DESCRIPTION_ROOM,
    );
    button.setText(text);

    const trig = Trigger.create();
    trig.addAction(() => {
      // Clears the focus; refreshBlight enables it again where it can be used
      button.setEnabled(false);
      const playerId = MapPlayer.fromEvent().id;
      this.pickBlight(playerId, (this.levels[playerId] ?? 0) + step);
      this.refreshBlight();
    });
    trig.triggerRegisterFrameEvent(button, FRAMEEVENT_CONTROL_CLICK);
    return button;
  }

  // Once the local player's achievements are in too, so the menu opens with
  // the levels they have unlocked
  private showMenu(): void {
    const localPlayerId = GetPlayerId(GetLocalPlayer());
    if (!this.waiting.has(localPlayerId) || !this.loaded.has(localPlayerId)) {
      return;
    }

    this.refreshHeroes();
    this.refreshBlight();
    this.menu.setVisible(true);
    this.achievementWindow.setVisible(true);
  }

  private pickHero(playerId: number, heroIndex: number): void {
    if (this.randomHeroes || !this.waiting.has(playerId)) return;
    if (heroIndex >= this.heroSetups(playerId).length) return;

    this.heroes[playerId] = heroIndex;
    if (GetPlayerId(GetLocalPlayer()) === playerId) this.refreshHeroes();
  }

  private pickBlight(playerId: number, level: number): void {
    if (!this.waiting.has(playerId)) return;
    if (level < 0 || !this.achievements.isUnlocked(playerId, level)) return;

    this.levels[playerId] = level;
  }

  private heroSetups(playerId: number) {
    return RACE_SETUPS[GameMap.PLAYER_RACES[playerId]].heroes;
  }

  private refreshHeroes(): void {
    const localPlayerId = GetPlayerId(GetLocalPlayer());
    this.raceTitle.setText(
      `|cffffffff${GameMap.PLAYER_RACES[localPlayerId]}|r`,
    );
    const setups = this.heroSetups(localPlayerId);
    for (let i = 0; i < MAX_HEROES; i++) {
      const icon = this.heroIcons[i];
      const setup = setups[i];
      const only = this.randomHeroes && i === this.heroes[localPlayerId];
      const shown = setup != null && (!this.randomHeroes || only);
      icon.visible = shown;
      if (!shown) continue;

      icon.clearPoints();
      icon.setPoint(
        FRAMEPOINT_TOP,
        this.menu,
        FRAMEPOINT_TOP,
        only ? 0 : (i - (setups.length - 1) / 2) * HERO_SPACING,
        -0.062,
      );
      icon.setTexture(setup.icon, 0, true);
      this.heroNames[i].setText(setup.name);
    }

    this.heroHighlight.clearPoints();
    this.heroHighlight.setPoint(
      FRAMEPOINT_BOTTOMLEFT,
      this.heroIcons[this.heroes[localPlayerId] ?? 0],
      FRAMEPOINT_BOTTOMLEFT,
      0,
      0,
    );

    const abilities = setups[this.heroes[localPlayerId] ?? 0].abilities;
    for (let i = 0; i < MAX_HERO_ABILITIES; i++) {
      const cell = this.abilityCells[i];
      const ability = abilities[i];
      cell.visible = ability != null;
      if (ability == null) continue;

      cell.clearPoints();
      cell.setPoint(
        FRAMEPOINT_TOP,
        this.menu,
        FRAMEPOINT_TOP,
        (i - (abilities.length - 1) / 2) * ABILITY_SPACING,
        -ABILITY_TOP,
      );
      this.abilityIcons[i].setTexture(BlzGetAbilityIcon(ability), 0, true);
      this.abilityTexts[i].setText(
        `|cffffcc00${GetObjectName(ability)}|r|n|n${BlzGetAbilityResearchExtendedTooltip(ability, 0)}`,
      );
    }
  }

  // Placed by refreshHeroes, which knows the selected hero
  private createAbilityIcon(index: number): void {
    const cell = Frame.createType(
      "heroAbilityCell",
      this.menu,
      index,
      "FRAME",
      "",
    );
    cell.setSize(ABILITY_ICON_SIZE, ABILITY_ICON_SIZE);
    const icon = Frame.createType(
      "heroAbilityIcon",
      cell,
      index,
      "BACKDROP",
      "",
    );
    icon.setAllPoints(cell);

    // Under the row, across the menu
    const tooltip = Frame.create("BoxedText", cell, 0, 100 + index);
    const text = Frame.createType(
      "heroAbilityText",
      tooltip,
      index,
      "TEXT",
      "",
    );
    text.setSize(0.3, 0);
    text.setPoint(
      FRAMEPOINT_TOP,
      this.menu,
      FRAMEPOINT_TOP,
      0,
      -ABILITY_TOP - ABILITY_ICON_SIZE - 0.014,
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

    this.abilityCells.push(cell);
    this.abilityIcons.push(icon);
    this.abilityTexts.push(text);
  }

  // Only touches the local player's UI
  private refreshBlight(): void {
    const localPlayerId = GetPlayerId(GetLocalPlayer());
    const level = this.levels[localPlayerId] ?? 0;
    const highest = this.achievements.highestUnlocked(localPlayerId);
    const blight = BLIGHT_LEVELS[level];

    this.previousButton.setEnabled(level > 0);
    this.nextButton.setEnabled(level < highest);
    this.levelLabel.setText(blightText(level));
    this.description.setText(
      level > 1
        ? `${blight.description}|n|cff808080Every rule of the levels below applies too.|r`
        : blight.description,
    );
    this.achievementWindow.refresh(
      localPlayerId,
      GameMap.PLAYER_RACES[localPlayerId],
    );
  }
}
