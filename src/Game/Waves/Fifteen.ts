import { Sounds } from "../../Utility/Sounds";
import { TasteForBlood } from "../CreepUpgrades/TasteForBlood";
import { CREEP_TYPE } from "../GameMap";
import { Wave } from "./Wave";

export const FIFTEEN: Wave = {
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
        unitTypeId: CREEP_TYPE.GARGOYLE,
      },
    ],
    [
      {
        delay: 0.1,
        count: 1,
        unitTypeId: CREEP_TYPE.COLOSSAL_GARGOYLE,
      },
    ],
  ],
  bonusUpgrades: [new TasteForBlood()],
  freeRerolls: 3,
  sound: Sounds.GARGOYLE_READY,
};
