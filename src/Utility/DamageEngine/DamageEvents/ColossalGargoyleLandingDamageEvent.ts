import { Unit } from "w3ts";
import { CREEP_TYPE, GameMap } from "../../../Game/GameMap";
import { isStandable, lastStandable } from "../../Ground";
import { TimerUtils } from "../../TimerUtils";
import { DamageEvent } from "../DamageEvent";
import type { ExtendedDamageInstance } from "../DamageEventController";

// From the hit to the ground, and the height its ground form keeps: the
// flyer's model, lifted so its feet clear the ground
const LANDING = 1;
const LANDED_HEIGHT = 150;
const TICK = 0.03125;

// A hit that would kill the Colossal Gargoyle in the air lands it instead:
// unhurt and untouchable, it comes down onto walkable ground on its island
// and becomes its ground form at full life. Its next death is its last
export class ColossalGargoyleLandingDamageEvent implements DamageEvent {
  // Landing now, by unit handle id
  public static readonly LANDING = new Set<number>();

  // A Chaos copy: the unit becomes its ground form 0.02 s after it has it
  private readonly chaosAbilityId = FourCC("A088");
  private readonly crowFormAbilityId = FourCC("Amrf");

  public event(damageInstance: ExtendedDamageInstance): void {
    const { target } = damageInstance;
    if (GetUnitTypeId(target) !== CREEP_TYPE.COLOSSAL_GARGOYLE) return;
    const landing = ColossalGargoyleLandingDamageEvent.LANDING;
    if (landing.has(damageInstance.targetUnitId)) {
      damageInstance.damage = 0;
      return;
    }
    if (damageInstance.damage < GetWidgetLife(target) - 0.405) return;

    damageInstance.damage = 0;
    landing.add(damageInstance.targetUnitId);
    this.land(Unit.fromHandle(target));
  }

  private land(gargoyle: Unit): void {
    const playerId = gargoyle.owner.id - 9;
    const fromX = gargoyle.x;
    const fromY = gargoyle.y;
    const fromHeight = gargoyle.getflyHeight();
    // Off the island, it comes down at the edge nearest it, towards its hero
    let toX = fromX;
    let toY = fromY;
    const hero = GameMap.PLAYER_VEHICLES[playerId]?.unit;
    if (!isStandable(playerId, fromX, fromY) && hero != null) {
      [toX, toY] = lastStandable(playerId, hero.x, hero.y, fromX, fromY);
    }

    gargoyle.invulnerable = true;
    gargoyle.pauseEx(true);
    gargoyle.setAnimation("stand");

    const ticks = Math.round(LANDING / TICK);
    let tick = 0;
    const t = TimerUtils.newTimer();
    t.start(TICK, true, () => {
      tick++;
      const f = tick / ticks;
      gargoyle.x = fromX + (toX - fromX) * f;
      gargoyle.y = fromY + (toY - fromY) * f;
      gargoyle.setflyHeight(fromHeight + (LANDED_HEIGHT - fromHeight) * f, 0);
      if (tick < ticks) return;

      TimerUtils.releaseTimer(t);
      // Chaos changes no paused unit
      gargoyle.pauseEx(false);
      gargoyle.addAbility(this.chaosAbilityId);
      this.whenLanded(gargoyle);
    });
  }

  private whenLanded(gargoyle: Unit): void {
    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      if (gargoyle.typeId === CREEP_TYPE.COLOSSAL_GARGOYLE) return;

      TimerUtils.releaseTimer(t);
      const u = gargoyle.handle;
      SetUnitState(u, UNIT_STATE_LIFE, BlzGetUnitMaxHP(u));
      BlzSetUnitMaxMana(u, 0);
      UnitAddAbility(u, this.crowFormAbilityId);
      UnitRemoveAbility(u, this.crowFormAbilityId);
      SetUnitFlyHeight(u, LANDED_HEIGHT, 0);
      gargoyle.invulnerable = false;
      ColossalGargoyleLandingDamageEvent.LANDING.delete(gargoyle.id);
    });
  }
}
