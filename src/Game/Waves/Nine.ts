import { Sounds } from "../../Utility/Sounds";
import { Bash } from "../CreepUpgrades/Bash";
import { CREEP_TYPE } from "../GameMap";
import { Wave } from "./Wave";

export const NINE: Wave = {
  portals: [
    [
      {
        delay: 1,
        count: 5,
        unitTypeId: CREEP_TYPE.GHOUL,
        attackImmediately: true,
      },
    ],
    [
      {
        delay: 2,
        count: 1,
        unitTypeId: CREEP_TYPE.CRAZED_GHOUL,
      },
      {
        delay: 0.03,
        count: 10,
        unitTypeId: CREEP_TYPE.GHOUL,
      },
    ],
  ],
  bonusUpgrades: [new Bash()],
  freeRerolls: 3,
  sound: Sounds.NO_GUTS_NO_GLORY,
  message: "|Cffff0000KEEP MOVING!|r",
};
