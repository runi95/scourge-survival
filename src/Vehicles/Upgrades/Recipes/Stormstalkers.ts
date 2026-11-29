import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";

const MULT = Math.PI / 180;

interface Wolf {
  unit: Unit;
  // Strayed too far: running back to the hero, past its enemies
  returning: boolean;
}

interface Pack {
  wolves: Wolf[];
  // Seconds until the cooldown running brings one back, 0 when none runs
  clock: number;
  timer: Timer;
}

export class Stormstalkers extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I08S");
  public readonly merchantItemTypeId = FourCC("I08T");
  public readonly recipe: number[] = [FourCC("I05I"), FourCC("I0F6")];

  private readonly packs = new Map<number, Pack>();
  private readonly wolfUnitId: number = FourCC("o006");
  private readonly orbAbilityId: number = FourCC("A06S");
  private readonly purgeAbilityId: number = FourCC("A066");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    // Fewer than 2 charges: the cooldown was running when the item was
    // dropped, and WeaponUpgradeSystem calls onAcquire once it is over, so a
    // wolf is back
    if (item.charges < 2) item.charges += 1;
    const pack: Pack = { wolves: [], clock: 0, timer: TimerUtils.newTimer() };
    this.packs.set(itemId, pack);
    for (let i = 0; i < item.charges; i++) {
      this.summon(vehicle.unit, owner, pack);
    }
    if (item.charges < 2) this.startCooldown(vehicle.unit, pack, weaponIndex);

    pack.timer.start(0.25, true, () => {
      const hero = vehicle.unit;
      if (pack.clock > 0) {
        pack.clock -= 0.25;
        if (pack.clock <= 0) {
          pack.clock = 0;
          item.charges += 1;
          this.summon(hero, owner, pack);
          if (item.charges < 2) this.startCooldown(hero, pack, weaponIndex);
        }
      }
      // (after the clock: a cooldown started here runs from the next tick on,
      // its full length)
      this.count(hero, item, pack, weaponIndex);

      for (const wolf of pack.wolves) {
        const { unit } = wolf;
        const dx = unit.x - hero.x;
        const dy = unit.y - hero.y;
        const distance = dx * dx + dy * dy;
        // Back to the hero: past every enemy from 1500 away until within 500
        // of it, fighting on the way from 900
        if (distance > 2250000) wolf.returning = true;
        else if (distance < 250000) wolf.returning = false;
        if (wolf.returning) {
          unit.issueOrderAt(OrderId.Move, hero.x, hero.y);
        } else if (distance > 810000 && unit.currentOrder !== OrderId.Attack) {
          // Once, fighting what it meets on the way (an attack-move given
          // again every tick cut off its bites)
          unit.issueOrderAt(OrderId.Attack, hero.x, hero.y);
        }
      }
    });
  }

  public onDrop(
    vehicle: Vehicle,
    _owner: MapPlayer,
    item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const pack = this.packs.get(itemId);
    this.packs.delete(itemId);
    if (pack == null) return;
    TimerUtils.releaseTimer(pack.timer);
    // (one that fell since the last tick takes its charge and starts the
    // cooldown, which WeaponUpgradeSystem keeps from the icon)
    this.count(vehicle.unit, item, pack, weaponIndex);
    for (const wolf of pack.wolves) {
      if (wolf.unit.isAlive()) wolf.unit.kill();
    }
    pack.wolves.length = 0;
  }

  // Wolves that fell each take a charge, and start the cooldown unless it is
  // running
  private count(hero: Unit, item: Item, pack: Pack, weaponIndex: number) {
    const before = pack.wolves.length;
    pack.wolves = pack.wolves.filter((w) => w.unit.isAlive());
    if (pack.wolves.length === before) return;
    item.charges = Math.max(0, item.charges - (before - pack.wolves.length));
    if (pack.clock <= 0) this.startCooldown(hero, pack, weaponIndex);
  }

  private startCooldown(hero: Unit, pack: Pack, weaponIndex: number) {
    pack.clock = this.cooldown;
    hero.startAbilityCooldown(
      weaponDummyAbilityIds[weaponIndex],
      this.cooldown,
    );
  }

  private summon(hero: Unit, owner: MapPlayer, pack: Pack) {
    const radians = RandomNumberGenerator.random(0, 359) * MULT;
    const wx = hero.x + 150 * Math.cos(radians);
    const wy = hero.y + 150 * Math.sin(radians);
    Effect.create(
      "Abilities/Spells/Orc/FeralSpirit/feralspirittarget.mdl",
      wx,
      wy,
    ).destroy();
    const unit = Unit.create(owner, this.wolfUnitId, wx, wy, hero.facing);
    // Its orb's button (an item ability on a unit: no icon or text), and its
    // orb's purge's, which the orb otherwise gives it with a button of its own
    unit.hideAbility(this.orbAbilityId, true);
    // unit.addAbility(this.purgeAbilityId);
    unit.hideAbility(this.purgeAbilityId, true);
    pack.wolves.push({ unit, returning: false });
  }
}
