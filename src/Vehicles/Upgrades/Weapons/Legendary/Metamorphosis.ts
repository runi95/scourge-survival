import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Group } from "../../../../Utility/Group";
import { Race } from "../../../../Game/Race";

// On purchase and every 60 seconds the hero itself casts Metamorphosis (A06F,
// AEme, its button hidden but for the order): after 0.5 s it is a Demon Huntress (E001) for
// 20 s, with 500 more life and a ranged chaos attack that splashes (range
// 600, 30 more damage), and every second it burns every enemy unit within
// 250 for 60. A morph drops the abilities scripts gave the hero unless they
// are permanent (this one, and Evasion, Slow Aura and Hardened Skin). Copies
// take turns: one waits, trying every 0.25 s, while another's form is on
// (from its cast till 22 s on: cast again during the morph, the hero turns
// straight back)
export class Metamorphosis extends WeaponUpgrade {
  public readonly name = "Metamorphosis";
  public readonly rarity = VehicleUpgradeRarity.LEGENDARY;
  public readonly race = Race.NIGHT_ELF;
  public readonly icon =
    "ReplaceableTextures/CommandButtons/BTNMetamorphosis.blp";
  public readonly cost = 500;
  public readonly cooldown = 60;
  public readonly itemTypeId = FourCC("I0FD");
  public readonly description = (
    _level: number,
  ) => `Every 60 seconds your hero turns into a demon for 20 seconds. The demon has more health, its attack hurls chaos that splashes around its target, and it burns every enemy unit around it.

Damage (burn): |cffffcc0060 per second|r
Damage (attack): |cffffcc00+30, chaos, splashes|r
Health: |cffffcc00+500|r
Range (attack): |cffffcc00600|r
Cooldown: |cffffcc0060s|r
Area of effect (burn): |cffffcc00250|r
Duration: |cffffcc0020s|r
Targets: |cffffcc00air & ground|r
Damage type: |cffffcc00spell (burn), chaos (attack)|r`;

  private readonly timers = new Map<number, Timer>();
  // Owner id => copies held: the ability is the hero's while it has one
  private readonly copies = new Map<number, number>();
  // Owner ids whose hero is in (or morphing into or out of) the form
  private readonly inForm = new Set<number>();
  private readonly metamorphosisAbilityId: number = FourCC("A06F");
  private readonly demonUnitTypeId: number = FourCC("E001");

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
      vehicle.unit.addAbility(this.metamorphosisAbilityId);
      vehicle.unit.hideAbility(this.metamorphosisAbilityId, true);
      // Or the morph itself takes it, and the form ends as it begins
      vehicle.unit.makeAbilityPermanent(true, this.metamorphosisAbilityId);
    }

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    const morph = () => {
      const hero = vehicle.unit;
      if (this.inForm.has(owner.id) || !hero.isAlive()) {
        t.start(0.25, false, morph);
        return;
      }

      // A hidden ability takes no order from a script in game: shown for the
      // order alone, in the same instant, so its button is never drawn
      hero.hideAbility(this.metamorphosisAbilityId, false);
      const cast = hero.issueImmediateOrder(OrderId.Metamorphosis);
      hero.hideAbility(this.metamorphosisAbilityId, true);
      if (!cast) {
        t.start(0.25, false, morph);
        return;
      }

      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.inForm.add(owner.id);
      this.burn(hero, owner);
      t.start(this.cooldown, false, morph);
    };
    // Not inside the pickup event
    t.start(0, false, morph);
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
    if (copies === 0) vehicle.unit.removeAbility(this.metamorphosisAbilityId);
  }

  // Every second of the form (the morph takes 0.5 s), enemies around the
  // demon burn
  private burn(hero: Unit, owner: MapPlayer): void {
    let ticks = 0;
    const t = TimerUtils.newTimer();
    t.start(1, true, () => {
      ticks++;
      if (ticks > 21) {
        TimerUtils.releaseTimer(t);
        this.inForm.delete(owner.id);
        return;
      }
      if (!hero.isAlive() || hero.typeId !== this.demonUnitTypeId) return;

      const at = Point.create(hero.x, hero.y);
      const grp = Group.fromRange(250, at);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        Effect.createAttachment(
          "Abilities/Spells/NightElf/Immolation/ImmolationDamage.mdl",
          u,
          "head",
        ).destroy();
        hero.damageTarget(
          u.handle,
          60,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
      });
      grp.destroy();
      at.destroy();
    });
  }
}
