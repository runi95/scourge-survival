import { Effect, Point, Trigger, Unit } from "w3ts";
import { GameMap } from "../Game/GameMap";
import type { MapPlayer } from "w3ts";
import { Log, LogLevel } from "../lib/Serilog/Serilog";
import { StringSink } from "../lib/Serilog/Sinks/StringSink";
import { GameOptions } from "../Game/GameOptions";
import { Globals } from "./Globals";
import { TimerUtils } from "./TimerUtils";
import type { Spawner } from "../Game/Spawner";
import { parseRace, Race } from "../Game/Race";
import { Difficulty, parseDifficulty } from "../Game/Difficulty";

const COMMAND_PREFIX = "-";

let isDebugLoggingEnabled = false;

export class Commands {
  private readonly gameOptions: GameOptions;
  private readonly player: MapPlayer;
  private readonly spawner: Spawner;
  private readonly changeRace: (this: void, race: Race) => void;
  private readonly chooseDifficulty: (
    this: void,
    difficulty: Difficulty,
  ) => void;
  private readonly resetProgress: (this: void) => void;

  constructor(
    gameOptions: GameOptions,
    player: MapPlayer,
    spawner: Spawner,
    changeRace: (this: void, race: Race) => void,
    chooseDifficulty: (this: void, difficulty: Difficulty) => void,
    resetProgress: (this: void) => void,
  ) {
    this.gameOptions = gameOptions;
    this.player = player;
    this.spawner = spawner;
    this.changeRace = changeRace;
    this.chooseDifficulty = chooseDifficulty;
    this.resetProgress = resetProgress;

    const trig = Trigger.create();
    trig.addAction(() => this.handleCommand());
    trig.registerPlayerChatEvent(player, "", false);
  }

  private handleCommand(): void {
    const input = GetEventPlayerChatString();
    if (!input.startsWith(COMMAND_PREFIX)) {
      return;
    }
    const parts = input.substring(COMMAND_PREFIX.length).split(" ");
    const command = parts[0].toLowerCase();
    const args = parts.length > 1 ? parts.slice(1) : [];

    switch (command) {
      case "zoom":
      case "cam":
        if (GetLocalPlayer() === this.player.handle) {
          const amount: number = parseInt(args[0]);
          if (!amount) {
            // player.sendMessage(Util.ColourString(COLOUR_CODES[COLOUR.RED], 'Invalid Amount'));
            return;
          }
          SetCameraField(CAMERA_FIELD_TARGET_DISTANCE, amount, 1);
        }
        break;
      case "tilt":
        if (GetLocalPlayer() === this.player.handle) {
          const amount: number = parseInt(args[0]);

          SetCameraField(CAMERA_FIELD_ANGLE_OF_ATTACK, amount, 1);
        }
        break;
    }

    if (!this.gameOptions.isDebugModeEnabled) return;

    switch (command) {
      case "race":
        (() => {
          const race = args.length === 1 ? parseRace(args[0]) : undefined;
          if (race == null) {
            print("Usage: -race human|orc|undead|nightelf");
            return;
          }
          this.changeRace(race);
        })();
        break;
      case "difficulty":
        (() => {
          const difficulty =
            args.length === 1 ? parseDifficulty(args[0]) : undefined;
          if (difficulty == null) {
            print("Usage: -difficulty easy|normal|hard|nightmare");
            return;
          }
          this.chooseDifficulty(difficulty);
        })();
        break;
      case "resetprogress":
        this.resetProgress();
        break;
      case "level":
        (() => {
          if (args.length !== 1) return;

          const vehicle = GameMap.PLAYER_VEHICLES[0];
          if (vehicle.unit == null) return;

          vehicle.unit.setHeroLevel(Number(args[0]), true);
        })();
        break;
      case "cd":
        (() => {
          const vehicle = GameMap.PLAYER_VEHICLES[this.player.id];
          if (vehicle.unit == null) return;

          vehicle.unit.resetCooldown();
        })();
        break;
      case "wave":
        (() => {
          if (args.length !== 1) return;
          GameMap.PLAYER_WAVES[this.player.id] = Number(args[0]);
        })();
        break;
      case "pause":
        print(
          `Wave timer ${this.spawner.toggleWaveTimerPause() ? "|cffff0000paused|r" : "|cff00ff00resumed|r"}`,
        );
        break;
      case "ability":
        (() => {
          if (args.length !== 1) return;
          const abilityId = FourCC(args[0]);

          const vehicle = GameMap.PLAYER_VEHICLES[0];
          if (vehicle.unit == null) return;

          print(abilityId);
          print(`Added ability? ${vehicle.unit.addAbility(abilityId)}`);
        })();
        break;
      case "item":
        (() => {
          const itemIds = args.filter((arg) => arg !== "");
          if (itemIds.length === 0) return;

          const vehicle = GameMap.PLAYER_VEHICLES[0];
          if (vehicle.unit == null) return;

          for (const itemId of itemIds) {
            vehicle.unit.addItemById(FourCC(itemId));
          }
        })();
        break;
      case "itemabil":
        (() => {
          if (args.length !== 1) return;

          const vehicle = GameMap.PLAYER_VEHICLES[0];
          if (vehicle.unit == null) return;

          const item = vehicle.unit.getItemInSlot(Number(args[0]));
          const abilities = [];
          for (let i = 0; i < 6; i++) {
            const ability = item.getAbilityByIndex(i);
            print(ability);
            if (ability == null) continue;

            // abilities.push(FourCCToString(BlzGetAbilityId(ability)));
            abilities.push(BlzGetAbilityId(ability));
          }

          print(`${item.name} => ${abilities.join(", ")}`);
        })();
        break;
      case "stock":
        (() => {
          if (args.length !== 1) return;

          const vehicle = GameMap.PLAYER_VEHICLES[0];
          if (vehicle.unit == null) return;

          print(GetUnitName(vehicle.weaponRecipeShop.handle));
          AddItemToStock(
            vehicle.weaponRecipeShop.handle,
            FourCC(args[0]),
            1,
            1,
          );
        })();
        break;
      case "rstock":
        (() => {
          if (args.length !== 1) return;

          const vehicle = GameMap.PLAYER_VEHICLES[0];
          if (vehicle.unit == null) return;

          print(GetUnitName(vehicle.weaponRecipeShop.handle));
          RemoveItemFromStock(vehicle.weaponRecipeShop.handle, FourCC(args[0]));
        })();
        break;
      case "hide":
        (() => {
          const vehicle = GameMap.PLAYER_VEHICLES[0];
          if (vehicle.unit == null) return;
          ShowUnit(
            vehicle.weaponRecipeShop.handle,
            IsUnitHidden(vehicle.weaponRecipeShop.handle),
          );
        })();
        break;
      case "spawn":
        (() => {
          if (args.length !== 1) return;

          const vehicle = GameMap.PLAYER_VEHICLES[0];
          if (vehicle.unit == null) return;

          const { x, y } = vehicle.unit;
          const tmp = Unit.create(vehicle.unit.owner, FourCC(args[0]), x, y);
          tmp.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 5);

          print(`${x}, ${y} => ${tmp.x}, ${tmp.y}`);
        })();
        break;
      case "effect":
        (() => {
          const [path, scaleArg, heightArg, secondsArg] = args.filter(
            (arg) => arg !== "",
          );
          if (path == null) {
            print("Usage: -effect <model path> [scale] [height] [seconds]");
            return;
          }

          const vehicle = GameMap.PLAYER_VEHICLES[this.player.id];
          if (vehicle.unit == null) return;

          // In front of the hero, so the hero's own model doesn't hide it
          const facing = vehicle.unit.facing * bj_DEGTORAD;
          const x = vehicle.unit.x + 250 * Math.cos(facing);
          const y = vehicle.unit.y + 250 * Math.sin(facing);
          const effect = Effect.create(path, x, y);
          if (effect == null) return;

          const scale = scaleArg != null ? Number(scaleArg) : 1;
          effect.scale = scale > 0 ? scale : 1;
          // Above the ground, for flying models (one setPosition: setting
          // x or y afterwards would drop it back to the ground)
          const height = heightArg != null ? Number(heightArg) : 0;
          if (height > 0) {
            const ground = Point.create(x, y);
            effect.setPosition(x, y, ground.z + height);
            ground.destroy();
          }
          // Facing the camera
          effect.setYaw(270 * bj_DEGTORAD);
          const given = secondsArg != null ? Number(secondsArg) : 5;
          const seconds = given > 0 ? given : 5;
          print(`Effect ${path} for ${seconds} seconds`);

          const t = TimerUtils.newTimer();
          t.start(seconds, false, () => {
            TimerUtils.releaseTimer(t);
            effect.destroy();
          });
        })();
        break;
      case "debug":
        isDebugLoggingEnabled = !isDebugLoggingEnabled;
        Log.Init([
          new StringSink(
            isDebugLoggingEnabled ? LogLevel.Debug : LogLevel.Information,
            print,
          ),
        ]);
        print(
          `Debug logging ${isDebugLoggingEnabled ? "|cff00ff00enabled|r" : "|cffff0000disabled|r"}`,
        );
    }
  }
}
