import { Frame, MapPlayer, Trigger } from "w3ts";
import { GameMap } from "./GameMap";
import { Difficulty, DIFFICULTIES, DIFFICULTY_SETUPS } from "./Difficulty";
import { MAX_HEROES, RACE_SETUPS } from "./Race";
import type { AchievementSystem } from "./AchievementSystem";
import { AchievementWindow } from "./AchievementWindow";

const HERO_ICON_SIZE = 0.04;
const HERO_SPACING = 0.06;
const CHECKMARK_SIZE = 0.024;
const CHECKMARK_GAP = 0.004;

export class GameSetupSystem {
  private readonly menu: Frame;
  private readonly heroIcons: Frame[] = [];
  private readonly heroNames: Frame[] = [];
  private readonly heroHighlight: Frame;
  private readonly heroTitle: Frame;
  private randomHeroes = false;
  private readonly buttons: Frame[] = [];
  private readonly checkmark: Frame;
  private readonly descriptions: Frame[] = [];
  private readonly achievementWindow: AchievementWindow;
  private readonly waiting = new Set<number>();
  // Their achievements have arrived
  private readonly loaded = new Set<number>();
  // Index into the player's race's heroes
  private readonly heroes: number[] = [];
  // Index into DIFFICULTIES
  private readonly difficulties: number[] = [];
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

    this.heroTitle = Frame.createType(
      "heroTitleFrame",
      this.menu,
      0,
      "TEXT",
      "",
    );
    this.heroTitle.setPoint(
      FRAMEPOINT_TOP,
      this.menu,
      FRAMEPOINT_TOP,
      0,
      -0.03,
    );
    this.heroTitle.setText("|cffffcc00Choose your hero|r");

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

    const difficultyTitle = Frame.createType(
      "difficultyTitleFrame",
      this.menu,
      0,
      "TEXT",
      "",
    );
    difficultyTitle.setPoint(
      FRAMEPOINT_TOP,
      this.menu,
      FRAMEPOINT_TOP,
      0,
      -0.135,
    );
    difficultyTitle.setText("|cffffcc00Choose your difficulty|r");

    for (let i = 0; i < DIFFICULTIES.length; i++) {
      const index = i;
      const difficulty = DIFFICULTIES[i];
      const setup = DIFFICULTY_SETUPS[difficulty];

      const button = Frame.create("ScriptDialogButton", this.menu, 0, i);
      button.setSize(0.1, 0.035);
      button.setPoint(
        FRAMEPOINT_TOPLEFT,
        this.menu,
        FRAMEPOINT_TOPLEFT,
        0.03 + CHECKMARK_SIZE + CHECKMARK_GAP,
        -0.16 - i * 0.045,
      );
      button.setText(`|c${setup.color}${difficulty}|r`);
      this.buttons.push(button);

      const description = Frame.createType(
        "descriptionFrame",
        button,
        0,
        "TEXT",
        "",
      );
      description.setSize(0.162, 0);
      description.setPoint(FRAMEPOINT_LEFT, button, FRAMEPOINT_RIGHT, 0.01, 0);
      this.descriptions.push(description);

      const trig = Trigger.create();
      trig.addAction(() => {
        button.setEnabled(false);
        button.setEnabled(
          this.isUnlocked(GetPlayerId(GetLocalPlayer()), index),
        );
        this.pickDifficulty(MapPlayer.fromEvent().id, index);
      });
      trig.triggerRegisterFrameEvent(button, FRAMEEVENT_CONTROL_CLICK);
    }

    this.checkmark = Frame.createType(
      "difficultyCheckmark",
      this.menu,
      0,
      "BACKDROP",
      "",
    );
    this.checkmark.setSize(CHECKMARK_SIZE, CHECKMARK_SIZE);
    this.checkmark.setTexture(
      "UI/Widgets/EscMenu/Human/checkbox-check.blp",
      0,
      true,
    );

    const startButton = Frame.create(
      "ScriptDialogButton",
      this.menu,
      0,
      DIFFICULTIES.length,
    );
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
      this.choose(playerId, DIFFICULTIES[this.difficulties[playerId] ?? 0]);
    });
    startTrig.triggerRegisterFrameEvent(startButton, FRAMEEVENT_CONTROL_CLICK);

    this.achievementWindow = new AchievementWindow(achievements, this.menu);
    this.refreshLocks();
    this.menu.setVisible(false);
  }

  // Once the online players are known
  public show(): void {
    this.achievements.load(GameMap.ONLINE_PLAYER_ID_LIST, (playerId) => {
      this.loaded.add(playerId);
      this.difficulties[playerId] = this.hardestUnlocked(playerId);
      if (GetPlayerId(GetLocalPlayer()) === playerId) this.showMenu();
    });

    this.randomHeroes = IsMapFlagSet(MAP_RANDOM_HERO);
    if (this.randomHeroes) {
      this.heroTitle.setText("|cffffcc00Your random hero|r");
    }

    for (const playerId of GameMap.ONLINE_PLAYER_ID_LIST) {
      this.waiting.add(playerId);
      this.difficulties[playerId] = this.hardestUnlocked(playerId);
      this.heroes[playerId] = this.randomHeroes
        ? GetRandomInt(0, this.heroSetups(playerId).length - 1)
        : 0;
    }

    this.showMenu();
  }

  public choose(playerId: number, difficulty: Difficulty, force = false): void {
    if (!this.waiting.has(playerId)) return;
    if (!force && !this.isUnlocked(playerId, DIFFICULTIES.indexOf(difficulty)))
      return;
    this.waiting.delete(playerId);

    const setup = DIFFICULTY_SETUPS[difficulty];
    GameMap.PLAYER_DIFFICULTIES[playerId] = difficulty;
    const scourge = MapPlayer.fromIndex(playerId + 9).handle;
    SetPlayerHandicap(scourge, setup.life);
    SetPlayerHandicapDamage(scourge, setup.damage);

    if (GetPlayerId(GetLocalPlayer()) === playerId) {
      this.menu.setVisible(false);
      this.achievementWindow.setVisible(false);
    }
    const hero = this.heroSetups(playerId)[this.heroes[playerId]];
    print(
      `${GameMap.coloredName(playerId)} ${this.randomHeroes ? "got" : "chose"} the ${hero.name} on |c${setup.color}${difficulty}|r.`,
    );
    this.onChosen(playerId, this.heroes[playerId]);
  }

  public complete(playerId: number): void {
    const difficulty = GameMap.PLAYER_DIFFICULTIES[playerId];
    if (difficulty == null) return;

    const setup = DIFFICULTY_SETUPS[difficulty];
    print(
      `${GameMap.coloredName(playerId)} has survived every wave on |c${setup.color}${difficulty}|r!`,
    );

    const index = DIFFICULTIES.indexOf(difficulty);
    const next = DIFFICULTIES[index + 1];
    const unlocksNext = next != null && !this.isUnlocked(playerId, index + 1);
    this.achievements.win(playerId, difficulty, GameMap.PLAYER_RACES[playerId]);
    if (unlocksNext) {
      DisplayTextToPlayer(
        Player(playerId),
        0,
        0,
        `Unlocked |c${DIFFICULTY_SETUPS[next].color}${next}|r for your next game.`,
      );
    }
  }

  public resetProgress(playerId: number): void {
    this.achievements.reset(playerId);
    this.difficulties[playerId] = this.hardestUnlocked(playerId);
    if (GetPlayerId(GetLocalPlayer()) !== playerId) return;

    this.refreshLocks();
    DisplayTextToPlayer(GetLocalPlayer(), 0, 0, "Achievements reset.");
  }

  // Once the local player's achievements are in too, so the menu opens with
  // the difficulties they have unlocked
  private showMenu(): void {
    const localPlayerId = GetPlayerId(GetLocalPlayer());
    if (!this.waiting.has(localPlayerId) || !this.loaded.has(localPlayerId)) {
      return;
    }

    this.refreshHeroes();
    this.refreshLocks();
    this.menu.setVisible(true);
    this.achievementWindow.setVisible(true);
  }

  private pickHero(playerId: number, heroIndex: number): void {
    if (this.randomHeroes || !this.waiting.has(playerId)) return;
    if (heroIndex >= this.heroSetups(playerId).length) return;

    this.heroes[playerId] = heroIndex;
    if (GetPlayerId(GetLocalPlayer()) === playerId) this.refreshHeroes();
  }

  private pickDifficulty(playerId: number, index: number): void {
    if (!this.waiting.has(playerId) || !this.isUnlocked(playerId, index)) {
      return;
    }

    this.difficulties[playerId] = index;
    if (GetPlayerId(GetLocalPlayer()) === playerId) this.refreshLocks();
  }

  private hardestUnlocked(playerId: number): number {
    for (let i = DIFFICULTIES.length - 1; i > 0; i--) {
      if (this.isUnlocked(playerId, i)) return i;
    }
    return 0;
  }

  private heroSetups(playerId: number) {
    return RACE_SETUPS[GameMap.PLAYER_RACES[playerId]].heroes;
  }

  private isUnlocked(playerId: number, index: number): boolean {
    return this.achievements.isUnlocked(playerId, DIFFICULTIES[index]);
  }

  private refreshHeroes(): void {
    const localPlayerId = GetPlayerId(GetLocalPlayer());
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
        -0.05,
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
  }

  private refreshLocks(): void {
    const localPlayerId = GetPlayerId(GetLocalPlayer());
    for (let i = 0; i < DIFFICULTIES.length; i++) {
      const unlocked = this.isUnlocked(localPlayerId, i);
      this.buttons[i].setEnabled(unlocked);
      this.descriptions[i].setText(
        unlocked
          ? DIFFICULTY_SETUPS[DIFFICULTIES[i]].description
          : `|cff808080Complete ${DIFFICULTIES[i - 1]} to unlock.|r`,
      );
    }
    this.checkmark.clearPoints();
    this.checkmark.setPoint(
      FRAMEPOINT_RIGHT,
      this.buttons[this.difficulties[localPlayerId] ?? 0],
      FRAMEPOINT_LEFT,
      -CHECKMARK_GAP,
      0,
    );
    this.achievementWindow.refresh(
      localPlayerId,
      GameMap.PLAYER_RACES[localPlayerId],
    );
  }
}
