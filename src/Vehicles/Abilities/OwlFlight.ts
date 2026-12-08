import { Effect, Timer, Trigger, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Globals } from "../../Utility/Globals";
import { isStandable } from "../../Utility/Ground";
import { TimerUtils } from "../../Utility/TimerUtils";

interface Flight {
  druid: Unit;
  owl: Unit;
  timer: Timer;
}

export class OwlFlight {
  private readonly owlFlightAbilityId = FourCC("A07Z");
  private readonly landAbilityId = FourCC("A07Y");
  private readonly owlUnitId = FourCC("n029");
  private readonly lasts = [3, 4, 5, 6, 7];
  // By the owl's handle id
  private readonly flights = new Map<number, Flight>();

  constructor() {
    const castTrig = Trigger.create();
    castTrig.addAction(() => {
      const ability = GetSpellAbilityId();
      if (ability === this.owlFlightAbilityId) {
        this.takeFlight(Unit.fromEvent());
      } else if (ability === this.landAbilityId) {
        Unit.fromEvent().kill();
      }
    });
    castTrig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_SPELL_EFFECT);

    const deathTrig = Trigger.create();
    deathTrig.addAction(() => {
      const flight = this.flights.get(GetHandleId(GetTriggerUnit()));
      if (flight != null) this.land(flight);
    });
    deathTrig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_DEATH);
  }

  // The druid flies along hidden and untouchable, kept at the last ground of
  // his own island the owl passed over: that is where he lands, so weapons
  // and the Scourge follow him there meanwhile
  private takeFlight(druid: Unit): void {
    const { owner } = druid;
    const level = druid.getAbilityLevel(this.owlFlightAbilityId);
    const { x, y, facing } = druid;
    const owl = Unit.create(owner, this.owlUnitId, x, y, facing);
    owl.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, this.lasts[level - 1]);
    const radians = facing * bj_DEGTORAD;
    owl.issueOrderAt(
      OrderId.Move,
      x + 4000 * Math.cos(radians),
      y + 4000 * Math.sin(radians),
    );
    SelectUnitForPlayerSingle(owl.handle, owner.handle);

    Effect.create(
      "Abilities/Spells/Human/Polymorph/PolyMorphTarget.mdl",
      x,
      y,
    ).destroy();
    druid.show = false;
    druid.invulnerable = true;

    const timer = TimerUtils.newTimer();
    const flight = { druid, owl, timer };
    this.flights.set(owl.id, flight);
    timer.start(0.05, true, () => {
      if (!druid.isAlive()) {
        this.land(flight);
        return;
      }
      if (!isStandable(owner.id, owl.x, owl.y)) return;

      druid.x = owl.x;
      druid.y = owl.y;
    });
  }

  private land(flight: Flight): void {
    const { druid, owl, timer } = flight;
    if (!this.flights.delete(owl.id)) return;

    TimerUtils.releaseTimer(timer);
    if (owl.isAlive()) owl.kill();
    druid.setPosition(druid.x, druid.y);
    druid.invulnerable = false;
    druid.show = true;
    if (!druid.isAlive()) return;

    SelectUnitForPlayerSingle(druid.handle, druid.owner.handle);
    Effect.create(
      "Abilities/Spells/Human/Polymorph/PolyMorphTarget.mdl",
      druid.x,
      druid.y,
    ).destroy();
  }
}
