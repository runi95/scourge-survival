import { TimerUtils } from "../Utility/TimerUtils";
import { DamageEngine } from "../Utility/DamageEngine/DamageEngine";
import {
  MapPlayer,
  Trigger,
  FogModifier,
  Unit,
  Rectangle,
  Sound,
  Effect,
} from "w3ts";
import { GameMap } from "./GameMap";
import { GameOptions } from "./GameOptions";
import { Debugger } from "./Debugger";
import type { Timer } from "w3ts";
import { Commands } from "../Utility/Commands";
import { VehicleUpgradeSystem } from "./VehicleUpgradeSystem";
import { Spawner } from "./Spawner";
import { Sounds } from "../Utility/Sounds";
import { RandomNumberGenerator } from "../Utility/RandomNumberGenerator";
import { Abilities } from "../Vehicles/Abilities/Abilities";
import { DamageEventController } from "../Utility/DamageEngine/DamageEventController";
import { CreepAbilityController } from "./CreepAbilityController";
import { CreepUpgrades } from "./CreepUpgrades/CreepUpgrades";
import { CreepWaveUpgrade } from "./CreepUpgrades/CreepWaveUpgrade";
import { waves } from "./Waves/index";
import { Scoreboard } from "./Scoreboard";
import { WeaponUpgradeSystem } from "../Vehicles/WeaponUpgradeSystem";
import { HeroSetup, initializePlayerRaces, Race, RACE_SETUPS } from "./Race";
import { OverdriveDamageEvent } from "../Utility/DamageEngine/DamageEvents/OverdriveDamageEvent";
import { BansheeShellDamageEvent } from "../Utility/DamageEngine/DamageEvents/BansheeShellDamageEvent";
import { GameSetupSystem } from "./GameSetupSystem";
import { DroppedCooldowns } from "../Utility/DroppedCooldowns";

// Set by `npm start` when config.json has "devSkipIntro"
declare const DEV_SKIP_INTRO: boolean | undefined;

export class Game {
  private readonly damageEngine = new DamageEngine();
  private readonly gameOptions = new GameOptions();
  private readonly debugger: Debugger;
  private readonly commands: Commands;
  private readonly gameMap = new GameMap();
  private readonly recipeShopUnitTypeId: number = FourCC("n00E");
  private readonly vehicleUpgradeSystem: VehicleUpgradeSystem;
  private readonly spawner: Spawner;
  private readonly abilities: Abilities;
  private readonly damageEventController: DamageEventController;
  // By player id, so a replaced hero (-race) can be registered too
  private readonly vehicleDeathTriggers: Trigger[] = [];
  private readonly creepAbilityController: CreepAbilityController;
  private readonly creepUpgrades = new CreepUpgrades();
  private readonly scoreboard = new Scoreboard();
  private readonly weaponUpgradeSystem = new WeaponUpgradeSystem();
  private readonly gameSetupSystem: GameSetupSystem;

  constructor() {
    this.debugger = new Debugger(this.gameOptions);
    initializePlayerRaces();
    this.vehicleUpgradeSystem = new VehicleUpgradeSystem();
    this.spawner = new Spawner(
      this.scoreboard,
      this.vehicleUpgradeSystem,
      (playerId) => this.gameSetupSystem.complete(playerId),
    );
    this.abilities = new Abilities();
    this.damageEventController = new DamageEventController();
    this.creepAbilityController = new CreepAbilityController();
    this.gameSetupSystem = new GameSetupSystem((playerId, heroIndex) =>
      this.deploy(playerId, heroIndex),
    );

    const availableCreepUpgradeIndexes =
      this.creepUpgrades.creepUpgradeTypes.map((_, i) => i);
    const currentUpgradeLevel = availableCreepUpgradeIndexes.map(() => 0);
    const getAvailableUpgradeIndex = () => {
      const availableCreepUpgradeIndex = RandomNumberGenerator.random(
        0,
        availableCreepUpgradeIndexes.length - 1,
      );
      const creepUpgradeIndex =
        availableCreepUpgradeIndexes[availableCreepUpgradeIndex];

      if (
        currentUpgradeLevel[creepUpgradeIndex]++ >=
        this.creepUpgrades.creepUpgradeTypes[creepUpgradeIndex].maxLevel
      ) {
        availableCreepUpgradeIndexes.splice(availableCreepUpgradeIndex, 1);
      }

      return creepUpgradeIndex;
    };

    for (const wave of waves) {
      const firstCreepUpgradeIndex = getAvailableUpgradeIndex();
      const upgrades: CreepWaveUpgrade[] = [
        {
          level: currentUpgradeLevel[firstCreepUpgradeIndex],
          upgrade: this.creepUpgrades.creepUpgradeTypes[firstCreepUpgradeIndex],
        },
      ];

      const secondCreepUpgradeIndex = getAvailableUpgradeIndex();
      upgrades.push({
        level: currentUpgradeLevel[secondCreepUpgradeIndex],
        upgrade: this.creepUpgrades.creepUpgradeTypes[secondCreepUpgradeIndex],
      });

      if (wave.bonusUpgrades != null) {
        upgrades.push(
          ...wave.bonusUpgrades.map((upgrade) => ({
            level: 1,
            upgrade,
          })),
        );
      }

      GameMap.WAVES.push({
        wave,
        upgrades,
      });
    }
  }

  public start(): void {
    GameMap.PLAYER_AREAS.push(
      Rectangle.create(-14336.0, 6144.0, -6400.0, 14080.0),
    ); // Red
    GameMap.PLAYER_AREAS.push(
      Rectangle.create(-5120.0, 6144.0, 2816.0, 14080.0),
    ); // Blue
    GameMap.PLAYER_AREAS.push(
      Rectangle.create(4096.0, 6144.0, 12032.0, 14080.0),
    ); // Teal
    GameMap.PLAYER_AREAS.push(
      Rectangle.create(-14336.0, -3072.0, -6400.0, 4864.0),
    ); // Purple
    GameMap.PLAYER_AREAS.push(
      Rectangle.create(-5120.0, -3072.0, 2816.0, 4864.0),
    ); // Yellow
    GameMap.PLAYER_AREAS.push(
      Rectangle.create(4096.0, -3072.0, 12032.0, 4864.0),
    ); // Orange
    GameMap.PLAYER_AREAS.push(
      Rectangle.create(-14336.0, -12416.0, -6400.0, -4480.0),
    ); // Green
    GameMap.PLAYER_AREAS.push(
      Rectangle.create(-5120.0, -12416.0, 2816.0, -4480.0),
    ); // Pink
    GameMap.PLAYER_AREAS.push(
      Rectangle.create(4096.0, -12416.0, 12032.0, -4480.0),
    ); // Grey

    const playerLeavesTrig: Trigger = Trigger.create();
    playerLeavesTrig.addAction(() => {
      const playerId = GetPlayerId(GetTriggerPlayer());
      GameMap.IS_PLAYER_ID_ONLINE[playerId] = false;
      GameMap.IS_PLAYER_DEFEATED[playerId] = true;
      const vehicle = GameMap.PLAYER_VEHICLES[playerId];
      if (vehicle.unit?.isAlive()) {
        vehicle.unit.kill();
      }

      DisplayTimedTextToForce(
        bj_FORCE_ALL_PLAYERS,
        5,
        `|c${GameMap.PLAYER_COLORS[playerId]}${GetPlayerName(
          GetTriggerPlayer(),
        )}|r has left the game!`,
      );
    });

    const hostilePlayer = MapPlayer.fromIndex(26);
    for (let i = 9; i < 18; i++) {
      const scourgePlayer = MapPlayer.fromIndex(i);
      const fogModifier = FogModifier.fromRect(
        scourgePlayer,
        FOG_OF_WAR_VISIBLE,
        Rectangle.fromHandle(GetPlayableMapRect()),
        false,
        false,
      );
      fogModifier.start();

      scourgePlayer.setState(PLAYER_STATE_GIVES_BOUNTY, 1);
      hostilePlayer.setAlliance(scourgePlayer, ALLIANCE_PASSIVE, true);
    }

    const startOfGameSound = Sound.create(
      Sounds.TREMBLE_MORTALS_AND_DESPAIR_DOOM_HAS_COME,
      false,
      false,
      true,
      10,
      10,
      "DefaultEAXON",
    );
    startOfGameSound.start();

    for (let i = 0; i < 9; i++) {
      const player = MapPlayer.fromIndex(i);
      new Commands(
        this.gameOptions,
        player,
        this.spawner,
        (race) => this.changeRace(player.id, race),
        (difficulty) =>
          this.gameSetupSystem.choose(player.id, difficulty, true),
        () => this.gameSetupSystem.resetProgress(player.id),
      );

      playerLeavesTrig.registerPlayerEvent(player, EVENT_PLAYER_LEAVE);
      if (
        player.slotState === PLAYER_SLOT_STATE_PLAYING &&
        player.controller === MAP_CONTROL_USER
      ) {
        GameMap.ONLINE_PLAYER_ID_LIST.push(i);
        GameMap.IS_PLAYER_ID_ONLINE.push(true);
        GameMap.IS_PLAYER_DEFEATED.push(false);

        player.setState(PLAYER_STATE_RESOURCE_GOLD, 500);

        // The hero comes once the player has chosen it (deploy)
        const [x, y] = this.heroStart(i);
        PanCameraToTimedForPlayer(player.handle, x, y, 0);

        const playerIndex = i;
        const vehicle = GameMap.PLAYER_VEHICLES[i];
        vehicle.weaponRecipeShop = Unit.create(
          MapPlayer.fromIndex(PLAYER_NEUTRAL_PASSIVE),
          this.recipeShopUnitTypeId,
          GameMap.PLAYER_AREAS[i].maxX - 2176,
          GameMap.PLAYER_AREAS[i].maxY - 896,
          270.0,
        );

        const playerName = player.name;
        const vehicleDeathTrig = Trigger.create();
        vehicleDeathTrig.addAction(() => {
          GameMap.IS_PLAYER_DEFEATED[playerIndex] = true;
          print(
            `|c${GameMap.PLAYER_COLORS[playerIndex]}${playerName}|r has been defeated!`,
          );
        });
        this.vehicleDeathTriggers[playerIndex] = vehicleDeathTrig;
      } else {
        GameMap.IS_PLAYER_ID_ONLINE.push(false);
        GameMap.IS_PLAYER_DEFEATED.push(true);
      }
    }

    this.abilities.initialize();
    this.creepAbilityController.initialize();
    this.spawner.initializeAI();
    this.vehicleUpgradeSystem.setMenuVisible(false);
    this.gameSetupSystem.show();
  }

  // Without the intro the hero starts where the transport would take it
  private heroStart(playerId: number): [number, number] {
    const area = GameMap.PLAYER_AREAS[playerId];
    return DEV_SKIP_INTRO === true
      ? [area.centerX, area.centerY]
      : [area.minX + 700, area.maxY - 700];
  }

  // The player has chosen their hero and difficulty: the hero arrives and
  // their first wave starts
  private deploy(playerId: number, heroIndex: number): void {
    const player = MapPlayer.fromIndex(playerId);
    const vehicle = GameMap.PLAYER_VEHICLES[playerId];
    const raceSetup = RACE_SETUPS[GameMap.PLAYER_RACES[playerId]];
    const hero = raceSetup.heroes[heroIndex] ?? raceSetup.heroes[0];
    const [x, y] = this.heroStart(playerId);
    const vehicleUnit = this.createHero(player, hero, x, y, 315.0);
    vehicle.unit = vehicleUnit;
    // (arriving in its transport, its starting weapon starts as it lands)
    if (DEV_SKIP_INTRO !== true) vehicle.isArriving = true;
    this.giveStartingWeapon(vehicleUnit, hero);
    GameMap.PLAYER_HEROES[playerId] = hero;
    if (hero.startingWeapon != null) {
      vehicle.upgradeMap.set(hero.startingWeapon.upgradeName, 1);
    }
    this.vehicleDeathTriggers[playerId].registerUnitEvent(
      vehicleUnit,
      EVENT_UNIT_DEATH,
    );
    this.creepAbilityController.registerVehicle(vehicleUnit);
    if (GetPlayerId(GetLocalPlayer()) === playerId) {
      this.vehicleUpgradeSystem.setMenuVisible(true);
    }

    if (DEV_SKIP_INTRO === true) {
      SelectUnitForPlayerSingle(vehicleUnit.handle, player.handle);
      PanCameraToTimedForPlayer(player.handle, x, y, 0);
    } else {
      this.startIntro(
        player,
        playerId,
        vehicleUnit,
        raceSetup.transportUnitTypeId,
      );
    }
    this.spawner.startFirstWave(playerId);
  }

  private createHero(
    player: MapPlayer,
    hero: HeroSetup,
    x: number,
    y: number,
    facing: number,
  ): Unit {
    const vehicleUnit = Unit.create(player, hero.heroUnitTypeId, x, y, facing);
    vehicleUnit.disableAbility(FourCC("A004"), true, true);
    vehicleUnit.disableAbility(FourCC("A006"), true, true);
    vehicleUnit.disableAbility(FourCC("A007"), true, true);
    vehicleUnit.disableAbility(FourCC("A008"), true, true);
    return vehicleUnit;
  }

  // Once the vehicle has the hero: a weapon fires as it is picked up
  private giveStartingWeapon(vehicleUnit: Unit, hero: HeroSetup): void {
    if (hero.startingWeapon == null) return;
    vehicleUnit.addItemById(hero.startingWeapon.itemTypeId);
  }

  // The hero arrives in its race's transport, which loses life over time and
  // lets the hero out where it dies
  private startIntro(
    player: MapPlayer,
    playerIndex: number,
    vehicleUnit: Unit,
    transportUnitTypeId: number,
  ): void {
    const x = vehicleUnit.x;
    const y = vehicleUnit.y;
    const vehicle = GameMap.PLAYER_VEHICLES[playerIndex];
    vehicle.isArriving = true;

    const zeppelinUnit = Unit.create(player, transportUnitTypeId, x, y, 315.0);
    zeppelinUnit.life = 110;
    zeppelinUnit.disableAbility(FourCC("Adro"), true, true);
    zeppelinUnit.disableAbility(FourCC("Sch3"), false, true);

    const loadTrigger = Trigger.create();
    loadTrigger.addAction(() => {
      const transportUnit = GetTransportUnit();
      BlzUnitDisableAbility(transportUnit, FourCC("Aloa"), true, true);

      SetCameraTargetControllerNoZForPlayer(
        player.handle,
        transportUnit,
        0,
        0,
        false,
      );
      IssuePointOrder(
        transportUnit,
        "move",
        GameMap.PLAYER_AREAS[playerIndex].centerX,
        GameMap.PLAYER_AREAS[playerIndex].centerY,
      );
      BlzUnitDisableAbility(transportUnit, FourCC("Amove"), false, true);
      SelectUnitForPlayerSingle(transportUnit, player.handle);

      loadTrigger.destroy();
    });
    loadTrigger.registerPlayerUnitEvent(
      player,
      EVENT_PLAYER_UNIT_LOADED,
      undefined,
    );
    zeppelinUnit.issueTargetOrder("load", vehicleUnit);

    const zeppelinDeathTrigger = Trigger.create();
    zeppelinDeathTrigger.addAction(() => {
      StopCameraForPlayerBJ(player.handle);
      SelectUnitForPlayerSingle(vehicleUnit.handle, player.handle);
      this.weaponUpgradeSystem.land(playerIndex);
      zeppelinDeathTrigger.destroy();
    });
    zeppelinDeathTrigger.registerUnitEvent(zeppelinUnit, EVENT_UNIT_DEATH);

    vehicle.transport = zeppelinUnit;

    let infernoCount = 0;
    const t: Timer = TimerUtils.newTimer();
    t.start(1.5, true, () => {
      Effect.create(
        "Units/Demon/Infernal/InfernalBirth.mdl",
        zeppelinUnit.x + RandomNumberGenerator.random(-400, 400) + 270,
        zeppelinUnit.y + RandomNumberGenerator.random(-400, 400) - 270,
      ).destroy();

      if (++infernoCount > 6) {
        TimerUtils.releaseTimer(t);
      }
    });
  }

  public changeRace(playerId: number, race: Race): void {
    const oldHero = GameMap.PLAYER_VEHICLES[playerId].unit;
    if (oldHero == null || !oldHero.isAlive()) return;

    GameMap.PLAYER_RACES[playerId] = race;
    const hero = this.replaceHero(playerId, RACE_SETUPS[race].heroes[0]);
    SelectUnitForPlayerSingle(hero.handle, hero.owner.handle);
    print(`${GetPlayerName(hero.owner.handle)} is now playing ${race}.`);
  }

  // A new hero in the old one's place, starting over: no items or upgrades
  // but its starting weapon, at the old one's level
  private replaceHero(playerId: number, setup: HeroSetup): Unit {
    const vehicle = GameMap.PLAYER_VEHICLES[playerId];
    const oldHero = vehicle.unit;
    for (let slot = 0; slot < 6; slot++) {
      const item = oldHero.getItemInSlot(slot);
      if (item == null) continue;
      oldHero.removeItem(item);
      const itemId = item.id;
      item.destroy();
      DroppedCooldowns.forget(itemId);
    }

    const hero = this.createHero(
      oldHero.owner,
      setup,
      oldHero.x,
      oldHero.y,
      oldHero.facing,
    );
    const level = GetHeroLevel(oldHero.handle);
    if (level > 1) hero.setHeroLevel(level, false);

    vehicle.unit = hero;
    this.giveStartingWeapon(hero, setup);
    GameMap.PLAYER_HEROES[playerId] = setup;
    vehicle.upgradeMap.clear();
    vehicle.skillMap.clear();
    OverdriveDamageEvent.ACTIVE[playerId] = false;
    BansheeShellDamageEvent.REMAINING[playerId] = 0;
    if (setup.startingWeapon != null) {
      vehicle.upgradeMap.set(setup.startingWeapon.upgradeName, 1);
    }

    this.vehicleDeathTriggers[playerId]?.registerUnitEvent(
      hero,
      EVENT_UNIT_DEATH,
    );
    this.creepAbilityController.registerVehicle(hero);
    oldHero.destroy();
    this.vehicleUpgradeSystem.rerollFree(playerId);
    return hero;
  }
}
