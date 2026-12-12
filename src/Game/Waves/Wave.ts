import { CreepUpgrade } from "../CreepUpgrades/CreepUpgrade";
import { CREEP_TYPE } from "../GameMap";
import { Sounds } from "../../Utility/Sounds";

export type PortalWave = {
  delay: number;
  // 0 spawns none: the group only waits its delay
  count: number;
  unitTypeId: CREEP_TYPE;
  attackImmediately?: boolean;
};

export type Wave = {
  bonusUpgrades?: CreepUpgrade[];
  portals: [PortalWave[], PortalWave[]];
  // Given at the start of the wave, with a ping at the second portal
  freeRerolls?: number;
  sound?: Sounds;
  message?: string;
};

export type WaveWithUpgrades = {
  wave: Wave;
  // Every stackable upgrade, in an order rolled once for every player; a
  // player's Blight level decides how many count and by how much
  // (CreepUpgradePlan)
  upgrades: CreepUpgrade[];
};
