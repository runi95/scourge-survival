import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";

interface Escort {
  wyrms: Unit[];
  timer: Timer;
}

// 2 Phantom Wyrms (u02Y: the Frost Wyrm u01R with Locust, Aloc, so they can't
// be harmed or targeted) for as long as the item is held. They follow the
// hero like Air Support's Flying Machines: every 2 s each attack-moves to a
// random spot within 250 of the hero, or moves there when it is 1000 or more
// away
export class PhantomWyrms extends WeaponUpgradeRecipe {
  public readonly cooldown = 2;
  public readonly itemTypeId = FourCC("I0FI");
  public readonly merchantItemTypeId = FourCC("I0FJ");
  public readonly recipe: number[] = [FourCC("I01Y"), FourCC("I05M")];

  private readonly escorts = new Map<number, Escort>();
  private readonly wyrmUnitTypeId: number = FourCC("u02Y");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const escort: Escort = { wyrms: [], timer: TimerUtils.newTimer() };
    this.escorts.set(itemId, escort);

    const tick = () => {
      const { x, y } = vehicle.unit;
      for (let i = 0; i < 2; i++) {
        const wyrm = escort.wyrms[i];
        // (they can't be harmed; this only puts back one something removed)
        if (wyrm == null || !wyrm.isAlive()) {
          escort.wyrms[i] = this.summon(owner, x, y);
          continue;
        }

        const dx = wyrm.x - x;
        const dy = wyrm.y - y;
        wyrm.issueOrderAt(
          dx * dx + dy * dy < 1000000 ? "attack" : "move",
          x + RandomNumberGenerator.random(-250, 250),
          y + RandomNumberGenerator.random(-250, 250),
        );
      }
    };
    tick();
    escort.timer.start(this.cooldown, true, tick);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const escort = this.escorts.get(itemId);
    this.escorts.delete(itemId);
    if (escort == null) return;
    TimerUtils.releaseTimer(escort.timer);
    for (const wyrm of escort.wyrms) {
      if (wyrm.isAlive()) wyrm.kill();
    }
  }

  private summon(owner: MapPlayer, x: number, y: number): Unit {
    const wx = x + RandomNumberGenerator.random(-250, 250);
    const wy = y + RandomNumberGenerator.random(-250, 250);
    Effect.create(
      "Abilities/Spells/Orc/FrostWyrm/feralspirittarget.mdl",
      wx,
      wy,
    ).destroy();
    return Unit.create(owner, this.wyrmUnitTypeId, wx, wy);
  }
}
