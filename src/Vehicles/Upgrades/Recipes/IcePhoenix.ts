import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";

interface Flight {
  phoenix: Unit | undefined;
  // Phoenix's own clock: 2 s steps, a phoenix at 0, gone at 23, again at 30
  step: number;
  timer: Timer;
  // Frost Fire: the unit riding under the phoenix while it is out, and the
  // timer that keeps it there
  rider: Unit | undefined;
  ride: Timer | undefined;
}

// Blizzard + Phoenix: Phoenix in ice, as strong as two. On purchase and every
// 60 s after, an Ice Phoenix (h00M: war3mapImported/IcePhoenix.mdx,
// invulnerable, 121 - 135 magic splash every 1.4 s, range 600, its missile
// the Frost Wyrm's, Afrc: Frost Attack slowing what it hits) appears within
// 250 of the hero. Every 2 s it attack-moves to a spot within 250 of the hero
// (moves there when it is 1000 or more away); it is killed after 46 s, as
// Phoenix's. Instead of Phoenix Fire it has Frost Fire: an unseen unit
// (h00N: the dummy's no model, Locust, invulnerable, flying) rides under it,
// at its flying height, kept there every 0.1 s, and attacks on its own:
// frost bolts (the Frost Tower's missile) at 45 - 55 every 0.5 s, range 600,
// air and ground, splashing (75 / 125 / 175 at 100 / 50 / 25%), with Frost
// Attack (Afrc) slowing everything they hit, splash too. It goes when the
// phoenix does
export class IcePhoenix extends WeaponUpgradeRecipe {
  public readonly cooldown = 60;
  public readonly itemTypeId = FourCC("I0G0");
  public readonly merchantItemTypeId = FourCC("I0G1");
  public readonly recipe: number[] = [FourCC("I05E"), FourCC("I01E")];

  private readonly flights = new Map<number, Flight>();
  private readonly phoenixUnitTypeId: number = FourCC("h00M");
  private readonly riderUnitTypeId: number = FourCC("h00N");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const flight: Flight = {
      phoenix: undefined,
      step: 0,
      timer: TimerUtils.newTimer(),
      rider: undefined,
      ride: undefined,
    };
    this.flights.set(itemId, flight);

    const tick = () => {
      const step = flight.step;
      flight.step = step >= this.cooldown / 2 - 1 ? 0 : step + 1;
      const hero = vehicle.unit;

      if (step === 0) {
        const phoenix = Unit.create(
          owner,
          this.phoenixUnitTypeId,
          hero.x + RandomNumberGenerator.random(-250, 250),
          hero.y + RandomNumberGenerator.random(-250, 250),
        );
        phoenix.issueTargetOrder(OrderId.Patrol, hero);
        flight.phoenix = phoenix;
        hero.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
        const rider = Unit.create(
          owner,
          this.riderUnitTypeId,
          phoenix.x,
          phoenix.y,
        );
        rider.setflyHeight(phoenix.getflyHeight(), 0);
        flight.rider = rider;
        const ride = TimerUtils.newTimer();
        flight.ride = ride;
        ride.start(0.1, true, () => {
          rider.x = phoenix.x;
          rider.y = phoenix.y;
        });
        return;
      }
      if (step === 23) {
        this.land(flight);
        return;
      }

      const phoenix = flight.phoenix;
      if (phoenix == null) return;
      const x = hero.x + RandomNumberGenerator.random(-250, 250);
      const y = hero.y + RandomNumberGenerator.random(-250, 250);
      const dx = phoenix.x - hero.x;
      const dy = phoenix.y - hero.y;
      if (dx * dx + dy * dy < 1000 * 1000) {
        phoenix.issueOrderAt(OrderId.Attack, x, y);
      } else {
        phoenix.issueOrderAt(OrderId.Move, x, y);
      }
    };
    flight.timer.start(2, true, tick);
    tick();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const flight = this.flights.get(itemId);
    this.flights.delete(itemId);
    if (flight == null) return;
    TimerUtils.releaseTimer(flight.timer);
    this.land(flight);
  }

  // Its time is up: the phoenix dies and its rider goes
  private land(flight: Flight): void {
    if (flight.ride != null) {
      TimerUtils.releaseTimer(flight.ride);
      flight.ride = undefined;
    }
    flight.rider?.destroy();
    flight.rider = undefined;
    flight.phoenix?.kill();
    flight.phoenix = undefined;
  }
}
