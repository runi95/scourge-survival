import { Effect, Item, MapPlayer, Timer } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Race } from "../../../../Game/Race";

// On purchase and every 60 seconds the hero itself casts Bladestorm (A06C,
// AOww, its button hidden but for the order): for 8 s it deals 300 a second to every enemy
// ground unit within 300, is immune to magic and can't cast its other spells.
// Bladestorm is an instant spell, so the hero keeps its order. A cast that is
// refused (the hero stunned, silenced or already spinning for another copy)
// is tried again every 0.25 s, so copies spin one after the other
export class Bladestorm extends WeaponUpgrade {
  public readonly name = "Bladestorm";
  public readonly rarity = VehicleUpgradeRarity.LEGENDARY;
  public readonly race = Race.ORC;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNWhirlwind.blp";
  public readonly cost = 500;
  public readonly cooldown = 60;
  public readonly itemTypeId = FourCC("I0FA");
  public readonly description = (
    _level: number,
  ) => `Every 60 seconds your hero becomes a whirling storm of blades for 8 seconds, cutting every enemy ground unit around it. While it spins it is immune to magic, but it can't cast its other spells.

Damage: |cffffcc00300 per second|r
Cooldown: |cffffcc0060s|r
Area of effect: |cffffcc00300|r
Duration: |cffffcc008s|r
Targets: |cffffcc00ground only!|r
Damage type: |cffffcc00spell|r`;

  private readonly timers = new Map<number, Timer>();
  // Owner id => copies held: the ability is the hero's while it has one
  private readonly copies = new Map<number, number>();
  private readonly bladestormAbilityId: number = FourCC("A06C");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const copies = this.copies.get(owner.id) ?? 0;
    this.copies.set(owner.id, copies + 1);
    if (copies === 0) {
      vehicle.unit.addAbility(this.bladestormAbilityId);
      vehicle.unit.hideAbility(this.bladestormAbilityId, true);
    }

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    const spin = () => {
      const hero = vehicle.unit;
      if (!hero.isAlive()) {
        t.start(0.25, false, spin);
        return;
      }

      // A hidden ability takes no order from a script in game: shown for the
      // order alone, in the same instant, so its button is never drawn
      hero.hideAbility(this.bladestormAbilityId, false);
      const cast = hero.issueImmediateOrder(OrderId.Whirlwind);
      hero.hideAbility(this.bladestormAbilityId, true);
      if (!cast) {
        t.start(0.25, false, spin);
        return;
      }

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      const whirl = Effect.createAttachment(
        "Abilities/Spells/Other/Tornado/TornadoElementalSmall.mdl",
        hero,
        "origin",
      );
      const end = TimerUtils.newTimer();
      end.start(8, false, () => {
        TimerUtils.releaseTimer(end);
        // Without the tornado's death sound
        whirl.setAlpha(0);
        whirl.setTimeScale(0);
        whirl.destroy();
      });
      t.start(this.cooldown, false, spin);
    };
    // Not inside the pickup event
    t.start(0, false, spin);
  }

  public onDrop(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const t = this.timers.get(itemId);
    this.timers.delete(itemId);
    TimerUtils.releaseTimer(t);

    const copies = (this.copies.get(owner.id) ?? 1) - 1;
    this.copies.set(owner.id, copies);
    if (copies === 0) vehicle.unit.removeAbility(this.bladestormAbilityId);
  }
}
