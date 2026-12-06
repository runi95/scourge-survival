import { Effect, Group, MapPlayer, Trigger, Unit } from "w3ts";
import { BlightRule, hasRule } from "../../Game/Blight";
import { CREEP_TYPE } from "../../Game/GameMap";

// Per creep of its Scourge that dies while it lives
const DAMAGE_PER_DEATH = 0.05;
const SCALE_PER_DEATH = 0.02;
const EFFECT = "Abilities/Spells/Items/AIsm/AIsmTarget.mdl";

interface Growth {
  deaths: number;
  // When it first grew: each death adds a share of these
  baseDamage: number;
  scale: number;
}

// With Unbound, the Crazed Ghoul grows stronger with every creep of its
// Scourge that dies while it lives: more damage and larger
export class CrazedGhoulGrowth {
  // By ghoul handle: what it started with, and how far it has grown
  private readonly growths = new Map<number, Growth>();

  constructor() {
    const trig = Trigger.create();
    trig.addAction(() => {
      const dying = Unit.fromEvent();
      const ownerId = dying.owner.id;
      if (ownerId < 9 || ownerId > 17) return;
      if (dying.typeId === CREEP_TYPE.CRAZED_GHOUL) {
        this.growths.delete(dying.id);
        return;
      }
      if (!hasRule(ownerId - 9, BlightRule.UNBOUND)) return;

      const ghouls = Group.create();
      ghouls.enumUnitsOfPlayer(MapPlayer.fromIndex(ownerId), null);
      ghouls.for(() => {
        const ghoul = Unit.fromEnum();
        if (ghoul.typeId === CREEP_TYPE.CRAZED_GHOUL && ghoul.isAlive()) {
          this.grow(ghoul);
        }
      });
      ghouls.destroy();
    });
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_DEATH);
  }

  private grow(ghoul: Unit) {
    let growth = this.growths.get(ghoul.id);
    if (growth == null) {
      growth = {
        deaths: 0,
        baseDamage: ghoul.getBaseDamage(0),
        scale: BlzGetUnitRealField(ghoul.handle, UNIT_RF_SCALING_VALUE),
      };
      this.growths.set(ghoul.id, growth);
    }
    growth.deaths++;
    // Added to what it has, so damage research it gets meanwhile stays
    ghoul.setBaseDamage(
      ghoul.getBaseDamage(0) +
        Math.max(1, Math.round(growth.baseDamage * DAMAGE_PER_DEATH)),
      0,
    );
    const scale = growth.scale * (1 + SCALE_PER_DEATH * growth.deaths);
    SetUnitScale(ghoul.handle, scale, scale, scale);
    Effect.createAttachment(EFFECT, ghoul, "origin").destroy();
  }
}
