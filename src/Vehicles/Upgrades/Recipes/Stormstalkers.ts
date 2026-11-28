import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Wolf {
  unit: Unit;
  // Seconds until its next pounce
  pounce: number;
  // Hidden mid-pounce
  leaping: boolean;
}

interface Pack {
  wolves: Wolf[];
  // Seconds until the cooldown running brings one back, 0 when none runs
  clock: number;
  timer: Timer;
}

// Feral Spirit + Orb of Lightning: Storm Wolves (o006: 46 - 47, 15% x2 crit,
// 1000 life, biting flyers too, and A06S: Orb of Lightning's orb on their
// bites, 70 more damage each and Orb of Lightning's purge, A066: the bitten
// loses its buffs, can't move for 1 s and gets its speed back over 3 s) for
// as long as the item is held, one for each of the item's charges (2, its
// object data's). A wolf that falls takes a charge and starts the 10 s
// cooldown, unless it is already running; when it is over a wolf comes back
// with its charge, and the cooldown starts again while one is still missing.
// The charges stay on the item through a drop. Every 2.5 s each wolf
// pounces on a random enemy unit within 600 of it (and 800 of the hero),
// farther than 200 from it if it can: it vanishes, the Feral Spirit art marks
// the spot, and 0.4 s later it lands beside the enemy and bites it, the bite
// purging it. Wolves more than 900 from the hero are sent back to it
export class Stormstalkers extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I08S");
  public readonly merchantItemTypeId = FourCC("I08T");
  public readonly recipe: number[] = [FourCC("I05I"), FourCC("I0F6")];

  private readonly packs = new Map<number, Pack>();
  private readonly wolfUnitId: number = FourCC("o006");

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
        if (wolf.leaping) continue;

        const dx = wolf.unit.x - hero.x;
        const dy = wolf.unit.y - hero.y;
        if (dx * dx + dy * dy > 810000) {
          wolf.unit.issueOrderAt("attack", hero.x, hero.y);
          continue;
        }

        wolf.pounce -= 0.25;
        if (wolf.pounce > 0) continue;
        if (this.pounce(hero, owner, wolf)) wolf.pounce = 2.5;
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
      wolf.unit.show = true;
      if (wolf.unit.isAlive()) wolf.unit.kill();
    }
    pack.wolves.length = 0;
  }

  // Wolves that fell each take a charge, and start the cooldown unless it is
  // running
  private count(hero: Unit, item: Item, pack: Pack, weaponIndex: number) {
    const before = pack.wolves.length;
    pack.wolves = pack.wolves.filter((w) => w.leaping || w.unit.isAlive());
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
    pack.wolves.push({ unit, pounce: 1.5, leaping: false });
  }

  // Returns false when there is nothing to pounce on
  private pounce(hero: Unit, owner: MapPlayer, wolf: Wolf): boolean {
    const near: Unit[] = [];
    const far: Unit[] = [];
    const grp = Group.fromRange(600, wolf.unit.point);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (!u.isVisible(owner)) return;
      const hx = u.x - hero.x;
      const hy = u.y - hero.y;
      if (hx * hx + hy * hy > 640000) return;

      const dx = u.x - wolf.unit.x;
      const dy = u.y - wolf.unit.y;
      if (dx * dx + dy * dy > 40000) far.push(u);
      else near.push(u);
    });
    grp.destroy();
    const pool = far.length > 0 ? far : near;
    if (pool.length === 0) return false;
    const target = pool[RandomNumberGenerator.random(0, pool.length - 1)];

    const { unit } = wolf;
    wolf.leaping = true;
    unit.show = false;
    Effect.create(
      "Abilities/Spells/Orc/FeralSpirit/feralspirittarget.mdl",
      target.x,
      target.y,
    ).destroy();

    const t = TimerUtils.newTimer();
    t.start(0.4, false, () => {
      TimerUtils.releaseTimer(t);
      wolf.leaping = false;
      if (!unit.isAlive()) return;

      // Beside the enemy, on the side it came from
      const angle = Atan2(unit.y - target.y, unit.x - target.x);
      unit.setPosition(
        target.x + 60 * Math.cos(angle),
        target.y + 60 * Math.sin(angle),
      );
      unit.facing = angle / MULT + 180;
      unit.show = true;
      if (!target.isAlive()) return;

      // (its orb purges what it bites)
      unit.issueTargetOrder("attack", target);
    });
    return true;
  }
}
