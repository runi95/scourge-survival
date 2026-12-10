import { Sounds } from "../../Utility/Sounds";
import { Undying } from "../CreepUpgrades/Undying";
import { CREEP_TYPE } from "../GameMap";
import { Wave } from "./Wave";

export const EIGHTEEN: Wave = {
  portals: [
    [
      {
        delay: 0.1,
        count: 8,
        unitTypeId: CREEP_TYPE.GHOUL,
      },
      {
        delay: 0.1,
        count: 6,
        unitTypeId: CREEP_TYPE.SKELETAL_MAGE,
      },
    ],
    [
      {
        delay: 0.1,
        count: 1,
        unitTypeId: CREEP_TYPE.ELDER_FROST_WYRM,
      },
    ],
  ],
  bonusUpgrades: [new Undying()],
  freeRerolls: 3,
  sound: Sounds.FROST_WYRM_WAR_CRY,
};
