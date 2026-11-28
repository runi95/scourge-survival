import { Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../../Utility/Globals";
import { Group } from "../../../../Utility/Group";
import { Race } from "../../../../Game/Race";
import { GameMap } from "../../../../Game/GameMap";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { AreaBurn } from "../../../../Utility/AreaBurn";

const MULT = Math.PI / 180;

export class Earthquake extends WeaponUpgrade {
  public readonly name = "Earthquake";
  public readonly rarity = VehicleUpgradeRarity.LEGENDARY;
  public readonly race = Race.ORC;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNEarthquake.blp";
  public readonly cost = 500;
  public readonly cooldown = 20;
  public readonly itemTypeId = FourCC("I0FB");
  public readonly description = (
    _level: number,
  ) => `Every 20 seconds the ground splits under the largest group of enemy ground units near your hero, or somewhere near your hero when there are none. For 8 seconds it shakes, slowing every enemy ground unit on it and damaging them every second.

Damage: |cffffcc0060 per second|r
Slow: |cffffcc00-75% movement speed|r
Cooldown: |cffffcc0020s|r
Range: |cffffcc00900|r
Area of effect: |cffffcc00300|r
Duration: |cffffcc008s|r
Targets: |cffffcc00ground only!|r
Damage type: |cffffcc00spell|r`;

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly earthquakeAbilityId: number = FourCC("A06D");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const quake = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const enemies = this.enemies(hero.x, hero.y, 900, owner);
      const { x, y } =
        enemies.length > 0
          ? this.largestGroup(enemies)
          : this.randomSpot(hero, owner);
      const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 10);
      dummy.addAbility(this.earthquakeAbilityId);
      if (!dummy.issueOrderAt(OrderId.Earthquake, x, y)) return;

      // Earthquake itself only hurts buildings: enemy ground units within 300
      // take 60 from the hero, at once and then every second, 8 times
      AreaBurn.start({
        source: hero,
        x,
        y,
        rings: [{ radius: 300, damage: 65 }],
        every: 1,
        ticks: 8,
        air: false,
        ground: true,
      });
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, quake);
    quake();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const t = this.timers.get(itemId);
    this.timers.delete(itemId);
    TimerUtils.releaseTimer(t);
  }

  // The enemy with the most enemies within 300 of it
  private largestGroup(enemies: Unit[]) {
    let target = enemies[0];
    let most = 0;
    for (const u of enemies) {
      let around = 0;
      for (const v of enemies) {
        const dx = v.x - u.x;
        const dy = v.y - u.y;
        if (dx * dx + dy * dy <= 300 * 300) around++;
      }
      if (around > most) {
        target = u;
        most = around;
      }
    }
    return { x: target.x, y: target.y };
  }

  // A random spot on walkable ground within 900 of the hero, in the player's
  // own area; the hero's own spot if 20 tries find none
  private randomSpot(hero: Unit, owner: MapPlayer) {
    const area = GameMap.PLAYER_AREAS[owner.id];
    for (let i = 0; i < 20; i++) {
      const radians = RandomNumberGenerator.random(0, 359) * MULT;
      const distance = RandomNumberGenerator.random(0, 900);
      const x = hero.x + distance * Math.cos(radians);
      const y = hero.y + distance * Math.sin(radians);
      if (
        area != null &&
        (x < area.minX || x > area.maxX || y < area.minY || y > area.maxY)
      )
        continue;
      // (true where it is not walkable)
      if (IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)) continue;

      return { x, y };
    }
    return { x: hero.x, y: hero.y };
  }

  // The visible enemy ground units within range of (x, y)
  private enemies(x: number, y: number, range: number, owner: MapPlayer) {
    const enemies: Unit[] = [];
    const at = Point.create(x, y);
    const grp = Group.fromRange(range, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
      if (!u.isVisible(owner)) return;
      if (!u.isEnemy(owner)) return;
      if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;
      if (u.isUnitType(UNIT_TYPE_FLYING)) return;

      enemies.push(u);
    });
    grp.destroy();
    at.destroy();
    return enemies;
  }
}
