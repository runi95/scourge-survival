import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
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
  // Seconds until the next wolf joins, counted from the last one that joined
  // or fell
  clock: number;
  timer: Timer;
}

// Storm Wolves (o006: 46 - 47, 15% x2 crit, 500 life, biting flyers too) for
// as long as the item is held: 1 at first, and another 10 s after the last
// one joined or fell while there are fewer than 2. Every 2.5 s each wolf
// pounces on a random enemy unit within 600 of it (and 800 of the hero),
// farther than 200 from it if it can: it vanishes, the Feral Spirit art marks
// the spot, and 0.4 s later it lands beside the enemy with a chain lightning
// (A000: 125, 4 targets, -15% a jump) at it. Wolves more than 900 from the
// hero are sent back to it
export class Stormstalkers extends WeaponUpgradeRecipe {
  public readonly cooldown = 10;
  public readonly itemTypeId = FourCC("I08S");
  public readonly merchantItemTypeId = FourCC("I08T");
  public readonly recipe: number[] = [FourCC("I00Q"), FourCC("I05I")];

  private readonly packs = new Map<number, Pack>();
  private readonly wolfUnitId: number = FourCC("o006");
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly chainLightningAbilityId: number = FourCC("A000");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const pack: Pack = { wolves: [], clock: 10, timer: TimerUtils.newTimer() };
    this.packs.set(itemId, pack);
    this.summon(vehicle.unit, owner, pack);
    vehicle.unit.startAbilityCooldown(
      weaponDummyAbilityIds[weaponIndex],
      this.cooldown,
    );

    pack.timer.start(0.25, true, () => {
      const hero = vehicle.unit;
      const before = pack.wolves.length;
      pack.wolves = pack.wolves.filter((w) => w.leaping || w.unit.isAlive());
      if (pack.wolves.length < before) {
        pack.clock = 10;
        hero.startAbilityCooldown(
          weaponDummyAbilityIds[weaponIndex],
          this.cooldown,
        );
      }

      if (pack.wolves.length < 2) {
        pack.clock -= 0.25;
        if (pack.clock <= 0) {
          this.summon(hero, owner, pack);
          pack.clock = 10;
          if (pack.wolves.length < 2) {
            hero.startAbilityCooldown(
              weaponDummyAbilityIds[weaponIndex],
              this.cooldown,
            );
          }
        }
      } else pack.clock = 10;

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
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const pack = this.packs.get(itemId);
    this.packs.delete(itemId);
    if (pack == null) return;
    TimerUtils.releaseTimer(pack.timer);
    for (const wolf of pack.wolves) {
      wolf.unit.show = true;
      if (wolf.unit.isAlive()) wolf.unit.kill();
    }
    pack.wolves.length = 0;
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

      unit.issueTargetOrder("attack", target);
      const dummy = Unit.create(owner, this.dummyUnitId, unit.x, unit.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 4);
      dummy.addAbility(this.chainLightningAbilityId);
      dummy.issueTargetOrder("chainlightning", target);
    });
    return true;
  }
}
