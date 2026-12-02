import { Item, MapPlayer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { Globals } from "../../../../Utility/Globals";
import { Race } from "../../../../Game/Race";
import { GameMap } from "../../../../Game/GameMap";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { AreaBurn } from "../../../../Utility/AreaBurn";
import { WeaponTimers } from "../../../../Utility/WeaponTimers";
import { densest, enemiesInRange } from "../../../../Utility/Enemies";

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
  ) => `Splits the ground under the largest group of enemy ground units near your hero, slowing and hurting every enemy ground unit on it.

Damage: |cffffcc0065 per second|r
Slow: |cffffcc00-75% movement speed|r
Cooldown: |cffffcc0020s|r
Range: |cffffcc00900|r
Area of effect: |cffffcc00300|r
Duration: |cffffcc008s|r
Targets: |cffffcc00ground only!|r
Damage type: |cffffcc00spell|r`;

  private readonly timers = new WeaponTimers();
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

      const enemies = enemiesInRange(owner, hero.x, hero.y, 900, {
        ground: true,
      });
      const { x, y } = densest(enemies, 300) ?? this.randomSpot(hero, owner);
      const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 10);
      dummy.addAbility(this.earthquakeAbilityId);
      if (!dummy.issueOrderAt(OrderId.Earthquake, x, y)) return;

      // Earthquake itself only hurts buildings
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

    this.timers.start(itemId, this.cooldown, quake);
    quake();
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    this.timers.release(itemId);
  }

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
      // True where it is not walkable
      if (IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)) continue;

      return { x, y };
    }
    return { x: hero.x, y: hero.y };
  }
}
