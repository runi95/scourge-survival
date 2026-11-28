import { Effect, Item, MapPlayer, Timer, Trigger, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";

const MULT = Math.PI / 180;

interface Lair {
  item: Item;
  wyrm: Unit | undefined;
  // Its attacks' base damage and cooldowns before it ate anything
  damage: number[];
  cooldown: number[];
  // Seconds until a fallen one is back
  back: number;
  // Seconds since its last kill
  hunger: number;
  timer: Timer;
}

// A Ravenous Wyrm (u02D) for as long as the item is held, a fallen one back
// 30 s later. Every enemy it kills makes it 10% bigger, stronger and faster
// (its attacks), up to 10 times; the item's charges are its kills. 20 s
// without a kill and it is back to its own size, strength and speed, and the
// charges to 0. A wyrm more than 900 from the hero is sent back to it
export class RavenousWyrm extends WeaponUpgradeRecipe {
  public readonly cooldown = 30;
  public readonly itemTypeId = FourCC("I0B0");
  public readonly merchantItemTypeId = FourCC("I0B1");
  public readonly recipe: number[] = [FourCC("I05M"), FourCC("I05M")];

  private readonly lairs = new Map<number, Lair>();
  private readonly wyrmUnitTypeId: number = FourCC("u02D");

  public onInitialize(): void {
    const trig = Trigger.create();
    trig.registerAnyUnitEvent(EVENT_PLAYER_UNIT_DEATH);
    trig.addAction(() => {
      const killer = GetKillingUnit();
      if (killer == null || GetUnitTypeId(killer) !== this.wyrmUnitTypeId)
        return;

      const wyrm = Unit.fromHandle(killer);
      if (!wyrm.isAlive()) return;
      let lair: Lair | undefined;
      this.lairs.forEach((l) => {
        if (l.wyrm === wyrm) lair = l;
      });
      if (lair == null) return;

      lair.hunger = 0;
      if (lair.item.charges >= 10) return;
      lair.item.charges += 1;
      this.grow(lair);
      Effect.createAttachment(
        "Abilities/Spells/Undead/DeathPact/DeathPactTarget.mdl",
        wyrm,
        "origin",
      ).destroy();
    });
  }

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const lair: Lair = {
      item,
      wyrm: undefined,
      damage: [],
      cooldown: [],
      back: 0,
      hunger: 0,
      timer: TimerUtils.newTimer(),
    };
    this.lairs.set(itemId, lair);
    item.charges = 0;

    const tick = () => {
      const hero = vehicle.unit;
      const { wyrm } = lair;
      if (wyrm == null || !wyrm.isAlive()) {
        if (wyrm != null) {
          lair.wyrm = undefined;
          lair.back = this.cooldown;
          lair.item.charges = 0;
          hero.startAbilityCooldown(
            weaponDummyAbilityIds[weaponIndex],
            this.cooldown,
          );
          // (counted down from the next tick: back as the icon's cooldown ends)
          return;
        }
        lair.back -= 0.5;
        if (lair.back <= 0) this.summon(hero, owner, lair);
        return;
      }

      lair.hunger += 0.5;
      if (lair.hunger >= 20 && lair.item.charges > 0) {
        lair.item.charges = 0;
        this.grow(lair);
      }

      const dx = wyrm.x - hero.x;
      const dy = wyrm.y - hero.y;
      if (dx * dx + dy * dy > 810000) {
        wyrm.issueOrderAt("move", hero.x, hero.y);
      } else if (wyrm.currentOrder == 0 && dx * dx + dy * dy > 160000) {
        wyrm.issueOrderAt("attack", hero.x, hero.y);
      }
    };
    tick();
    lair.timer.start(0.5, true, tick);
  }

  public onDrop(
    vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const lair = this.lairs.get(itemId);
    this.lairs.delete(itemId);
    if (lair == null) return;
    TimerUtils.releaseTimer(lair.timer);
    const { wyrm } = lair;
    if (wyrm == null) return;
    if (wyrm.isAlive()) {
      wyrm.kill();
    } else {
      // Fallen since the last tick: its 30 s on the icon, as the tick would
      // have put it, to be kept through the drop
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
    }
  }

  private summon(hero: Unit, owner: MapPlayer, lair: Lair) {
    const radians = RandomNumberGenerator.random(0, 359) * MULT;
    const x = hero.x + 200 * Math.cos(radians);
    const y = hero.y + 200 * Math.sin(radians);
    Effect.create(
      "Abilities/Spells/Orc/FrostWyrm/feralspirittarget.mdl",
      x,
      y,
    ).destroy();
    const wyrm = Unit.create(owner, this.wyrmUnitTypeId, x, y);
    lair.wyrm = wyrm;
    lair.damage = [wyrm.getBaseDamage(0), wyrm.getBaseDamage(1)];
    lair.cooldown = [wyrm.getAttackCooldown(0), wyrm.getAttackCooldown(1)];
    lair.hunger = 0;
    lair.item.charges = 0;
  }

  // Its size, damage and attack rate for the kills on the item's charges
  // (fully fed, twice the damage twice as often: its attack's swing, 0.5 s
  // to the hit and 0.55 s back, fits in the 1.5 s)
  private grow(lair: Lair) {
    const { wyrm } = lair;
    if (wyrm == null) return;
    const growth = 1 + 0.1 * lair.item.charges;
    for (const weapon of [0, 1]) {
      wyrm.setBaseDamage(Math.floor(lair.damage[weapon] * growth), weapon);
      wyrm.setAttackCooldown(lair.cooldown[weapon] / growth, weapon);
    }
    wyrm.setScale(growth, growth, growth);
  }
}
