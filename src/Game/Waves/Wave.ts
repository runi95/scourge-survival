import { CreepUpgrade } from "../CreepUpgrades/CreepUpgrade";
import { CreepWaveUpgrade } from "../CreepUpgrades/CreepWaveUpgrade";
import { CREEP_TYPE } from "../GameMap";
import { Sounds } from "../../Utility/Sounds";

export type PortalWave = {
  delay: number;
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
  upgrades: CreepWaveUpgrade[];
};
