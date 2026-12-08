import { CREEP_TYPE } from "../GameMap";
import { Wave } from "./Wave";

export const SIXTEEN: Wave = {
  portals: [
    [
      {
        delay: 0.1,
        count: 10,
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
        unitTypeId: CREEP_TYPE.FROST_WYRM,
      },
      {
        delay: 0.1,
        count: 5,
        unitTypeId: CREEP_TYPE.GARGOYLE,
      },
    ],
  ],
};
