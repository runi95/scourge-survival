import { CREEP_TYPE } from "../GameMap";
import { Wave } from "./Wave";

export const SEVENTEEN: Wave = {
  portals: [
    [
      {
        delay: 0.1,
        count: 1,
        unitTypeId: CREEP_TYPE.FROST_WYRM,
      },
      {
        delay: 0.05,
        count: 12,
        unitTypeId: CREEP_TYPE.GHOUL,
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
        count: 6,
        unitTypeId: CREEP_TYPE.GARGOYLE,
      },
      {
        delay: 0.1,
        count: 4,
        unitTypeId: CREEP_TYPE.NECROMANCER,
      },
    ],
  ],
};
