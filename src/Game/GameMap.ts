import type { HeroSetup, Race } from "./Race";
import type { CreepUpgradePlan } from "./CreepUpgrades/CreepUpgradePlan";
import { Rectangle } from "w3ts";
import { Vehicle } from "../Vehicles/Vehicle";
import { Creep } from "./Creep";
import { WaveWithUpgrades } from "./Waves/Wave";

export class GameMap {
  public static readonly ONLINE_PLAYER_ID_LIST: number[] = [];
  public static readonly IS_PLAYER_ID_ONLINE: boolean[] = [];
  public static readonly IS_PLAYER_DEFEATED: boolean[] = [];
  public static readonly PLAYER_COLORS = [
    "ffff0303",
    "ff0042ff",
    "ff1ce6b9",
    "ff540081",
    "fffffc00",
    "fffe8a0e",
    "ff20c000",
    "ffe55bb0",
    "ff959697",
    "ff7ebff1",
    "ff106246",
    "ff4a2a04",
    "ff9b0000",
    "ff0000c3",
    "ff00eaff",
    "ffbe00fe",
    "ffebcd87",
    "fff8a48b",
    "ffbfff80",
    "ffdcb9eb",
    "ff282828",
    "ffebf0ff",
    "ff00781e",
    "ffa46f33",
  ];

  // The player's name in their colour
  public static coloredName(playerId: number): string {
    return `|c${this.PLAYER_COLORS[playerId]}${GetPlayerName(Player(playerId))}|r`;
  }
  public static readonly PLAYER_AREAS: Rectangle[] = [];
  public static readonly PLAYER_VEHICLES: Vehicle[] = [
    new Vehicle(),
    new Vehicle(),
    new Vehicle(),
    new Vehicle(),
    new Vehicle(),
    new Vehicle(),
    new Vehicle(),
    new Vehicle(),
    new Vehicle(),
  ];
  // Waves started, by player id
  public static readonly PLAYER_WAVES: number[] = [0, 0, 0, 0, 0, 0, 0, 0, 0];
  public static readonly PLAYER_RACES: Race[] = [];
  // Chosen at the start; undefined until then
  public static readonly PLAYER_BLIGHT: number[] = [];
  public static readonly PLAYER_CREEP_UPGRADES: CreepUpgradePlan[] = [];
  public static readonly PLAYER_HEROES: HeroSetup[] = [];
  public static readonly IS_PLAYER_VICTORIOUS: boolean[] = [];
  public static readonly REMAINING_PLAYER_CREEPS: Map<number, Creep>[] = [];
  public static readonly WAVES: WaveWithUpgrades[] = [];
}

export enum CREEP_TYPE {
  SKELETON_WARRIOR = FourCC("u001"),
  GIANT_SKELETON_WARRIOR = FourCC("u00F"),
  SKELETAL_MAGE = FourCC("u002"),
  MEAT_WAGON = FourCC("u004"),
  ANCIENT_SKELETAL_MAGE = FourCC("u00I"),
  GHOUL = FourCC("u003"),
  CRAZED_GHOUL = FourCC("u00J"),
  NECROMANCER = FourCC("u005"),
  DEATHLESS_NECROMANCER = FourCC("u00K"),
  GARGOYLE = FourCC("u007"),
  COLOSSAL_GARGOYLE = FourCC("u034"),
  // The ground form it lands as when first killed
  COLOSSAL_GARGOYLE_LANDED = FourCC("u036"),
  ELDER_FROST_WYRM = FourCC("u037"),
  FROST_WYRM = FourCC("u006"),
}
