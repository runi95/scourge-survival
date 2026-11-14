import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

const MULT = Math.PI / 180;

interface Pit {
  x: number;
  y: number;
  // Seconds until it is armed
  arming: number;
  stakes: Effect[];
}

interface Diggings {
  pits: Pit[];
  // Enemies at the bottom of a pit, with the seconds they have left there
  fallen: { unit: Unit; left: number }[];
  timers: Timer[];
}

// Every 3.5 seconds a hidden pit lined with poisoned stakes is dug under the
// hero (up to 4, armed after 1 s, marked for its player by 3 Dryad spears).
// When an enemy ground unit comes within 175 of an armed pit the ground caves
// in: the 3 enemy ground units nearest it within 175 fall in and the pit is
// gone. Each takes 120, then it is out of the fight at the bottom (hidden and
// paused) for 2.5 s, taking 30 a second, and it climbs out poisoned (A066:
// 50% slower for 3 s)
export class Pitfall extends WeaponUpgradeRecipe {
  public readonly cooldown = 3.5;
  public readonly itemTypeId = FourCC("I0DG");
  public readonly merchantItemTypeId = FourCC("I0DH");
  public readonly recipe: number[] = [FourCC("I05O"), FourCC("I003")];

  private readonly diggings = new Map<number, Diggings>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly poisonAbilityId: number = FourCC("A066");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const diggings: Diggings = { pits: [], fallen: [], timers: [] };
    this.diggings.set(itemId, diggings);

    const digs = TimerUtils.newTimer();
    digs.start(this.cooldown, true, () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      if (diggings.pits.length >= 4) this.close(diggings.pits.shift());
      diggings.pits.push(this.dig(owner, hero.x, hero.y));
    });

    const watches = TimerUtils.newTimer();
    watches.start(0.1, true, () => {
      this.watch(vehicle.unit, owner, diggings);
    });
    diggings.timers.push(digs, watches);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const diggings = this.diggings.get(itemId);
    this.diggings.delete(itemId);
    if (diggings == null) return;
    for (const t of diggings.timers) TimerUtils.releaseTimer(t);
    for (const pit of diggings.pits) this.close(pit);
    for (const { unit } of diggings.fallen) this.climbOut(unit);
  }

  private dig(owner: MapPlayer, x: number, y: number): Pit {
    const stakes: Effect[] = [];
    const start = RandomNumberGenerator.random(0, 119);
    for (let i = 0; i < 3; i++) {
      const radians = (start + 120 * i) * MULT;
      const stake = Effect.create(
        "Abilities/Weapons/Dryadmissile/Dryadmissile.mdl",
        x + 35 * Math.cos(radians),
        y + 35 * Math.sin(radians),
      );
      stake.setYaw(radians + Math.PI);
      stake.setPitch(-1.3);
      stake.setHeight(15);
      // Only its own player sees where the pits are
      if (GetLocalPlayer() !== owner.handle) stake.setAlpha(0);
      stakes.push(stake);
    }
    return { x, y, arming: 1, stakes };
  }

  private close(pit: Pit | undefined) {
    if (pit == null) return;
    for (const stake of pit.stakes) stake.destroy();
  }

  private watch(hero: Unit, owner: MapPlayer, diggings: Diggings) {
    for (let i = diggings.fallen.length - 1; i >= 0; i--) {
      const fallen = diggings.fallen[i];
      fallen.left -= 0.1;
      const { unit } = fallen;
      if (unit.isAlive() && fallen.left > 0) {
        hero.damageTarget(
          unit.handle,
          3,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
        continue;
      }
      diggings.fallen.splice(i, 1);
      this.climbOut(unit);
      if (!unit.isAlive()) continue;
      const dummy = Unit.create(owner, this.dummyUnitId, unit.x, unit.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.addAbility(this.poisonAbilityId);
      dummy.issueTargetOrder("slow", unit);
    }

    for (let i = diggings.pits.length - 1; i >= 0; i--) {
      const pit = diggings.pits[i];
      if (pit.arming > 0) {
        pit.arming -= 0.1;
        continue;
      }
      const victims = this.victims(owner, pit);
      if (victims.length === 0) continue;

      diggings.pits.splice(i, 1);
      this.close(pit);
      Effect.create(
        "Objects/Spawnmodels/Undead/ImpaleTargetDust/ImpaleTargetDust.mdl",
        pit.x,
        pit.y,
      ).destroy();
      for (const victim of victims) {
        hero.damageTarget(
          victim.handle,
          120,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
        if (!victim.isAlive()) continue;
        // At the bottom of the pit
        BlzPauseUnitEx(victim.handle, true);
        victim.show = false;
        diggings.fallen.push({ unit: victim, left: 2.5 });
      }
    }
  }

  // The 3 enemy ground units nearest the pit within 175 of it
  private victims(owner: MapPlayer, pit: Pit): Unit[] {
    const victims: Unit[] = [];
    const at = Point.create(pit.x, pit.y);
    const grp = Group.fromRange(175, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.show) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      victims.push(u);
    });
    grp.destroy();
    at.destroy();
    const distance = (u: Unit) => (u.x - pit.x) ** 2 + (u.y - pit.y) ** 2;
    victims.sort((a, b) => distance(a) - distance(b));
    return victims.slice(0, 3);
  }

  private climbOut(unit: Unit) {
    unit.show = true;
    BlzPauseUnitEx(unit.handle, false);
  }
}
