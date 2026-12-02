import { Sounds } from "../../Utility/Sounds";
import { CriticalStrike } from "../CreepUpgrades/CriticalStrike";
import { CREEP_TYPE } from "../GameMap";
import { Wave } from "./Wave";

export const THREE: Wave = {
  portals: [
    [
      {
        delay: 0.1,
        count: 5,
        unitTypeId: CREEP_TYPE.SKELETON_WARRIOR,
      },
      {
        delay: 0.1,
        count: 3,
        unitTypeId: CREEP_TYPE.SKELETAL_MAGE,
      },
      {
        delay: 0.1,
        count: 5,
        unitTypeId: CREEP_TYPE.SKELETON_WARRIOR,
      },
    ],
    [
      {
        delay: 0.1,
        count: 1,
        unitTypeId: CREEP_TYPE.GIANT_SKELETON_WARRIOR,
        attackImmediately: true,
      },
    ],
  ],
  bonusUpgrades: [new CriticalStrike()],
  freeRerolls: 2,
  sound: Sounds.SKELETON_WHAT,
};
