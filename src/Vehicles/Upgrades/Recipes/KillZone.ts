import { Effect, Item, MapPlayer, Point, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";

interface Zone {
  stake: Unit | undefined;
  markers: Effect[];
  // Seconds the current kill zone has left
  left: number;
  timers: Timer[];
}

// Every 30 seconds a ranging stake (n01T) under the hero marks a kill zone
// 450 around it for 20 s, ringed by 8 small stakes. Every 0.4 s while it
// lasts a boulder falls (0.4 s) on a random enemy ground unit in the zone: 45
// to every enemy ground unit within 150 of where it lands
export class KillZone extends WeaponUpgradeRecipe {
  public readonly cooldown = 30;
  public readonly itemTypeId = FourCC("I08K");
  public readonly merchantItemTypeId = FourCC("I08L");
  public readonly recipe: number[] = [FourCC("I05F"), FourCC("I003")];

  private readonly zones = new Map<number, Zone>();
  private readonly stakeUnitId: number = FourCC("n01T");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const zone: Zone = { stake: undefined, markers: [], left: 0, timers: [] };
    this.zones.set(itemId, zone);

    const plant = () => {
      const hero = vehicle.unit;
      hero.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.clear(zone);
      const { x, y } = hero;
      zone.stake = Unit.create(owner, this.stakeUnitId, x, y, 270);
      zone.left = 20;
      for (let i = 0; i < 8; i++) {
        const radians = (i * Math.PI) / 4;
        const marker = Effect.create(
          "units/orc/SentryWard/SentryWard.mdl",
          x + 450 * Math.cos(radians),
          y + 450 * Math.sin(radians),
        );
        marker.scale = 0.4;
        zone.markers.push(marker);
      }
    };
    plant();
    const plants = TimerUtils.newTimer();
    plants.start(this.cooldown, true, plant);

    const barrage = TimerUtils.newTimer();
    barrage.start(0.4, true, () => {
      const { stake } = zone;
      if (stake == null) return;
      zone.left -= 0.4;
      if (zone.left <= 0) {
        this.clear(zone);
        return;
      }
      const inside = this.enemies(stake.x, stake.y, 450, owner);
      if (inside.length === 0) return;
      const target = inside[RandomNumberGenerator.random(0, inside.length - 1)];
      this.drop(vehicle.unit, owner, target.x, target.y);
    });
    zone.timers.push(plants, barrage);
  }

  public onDrop(
    _vehicle: Vehicle,
    _owner: MapPlayer,
    _item: Item,
    itemId: number,
    _weaponIndex: number,
  ): void {
    const zone = this.zones.get(itemId);
    this.zones.delete(itemId);
    if (zone == null) return;
    for (const t of zone.timers) TimerUtils.releaseTimer(t);
    zone.timers.length = 0;
    this.clear(zone);
  }

  private clear(zone: Zone) {
    if (zone.stake != null) zone.stake.kill();
    zone.stake = undefined;
    for (const marker of zone.markers) {
      // Without the ward's death sound
      marker.setAlpha(0);
      marker.setTimeScale(0);
      marker.destroy();
    }
    zone.markers.length = 0;
  }

  // A boulder falls onto the spot
  private drop(hero: Unit, owner: MapPlayer, x: number, y: number) {
    const fall = Effect.create(
      "Abilities/Weapons/DemolisherMissile/DemolisherMissile.mdl",
      x,
      y,
    );
    fall.scale = 1.5;
    let height = 800;
    fall.setHeight(height);

    const t = TimerUtils.newTimer();
    t.start(0.05, true, () => {
      height -= 100;
      if (height > 0) {
        fall.setHeight(height);
        return;
      }
      TimerUtils.releaseTimer(t);
      fall.destroy();
      for (const u of this.enemies(x, y, 150, owner)) {
        hero.damageTarget(
          u.handle,
          45,
          false,
          false,
          ATTACK_TYPE_SIEGE,
          DAMAGE_TYPE_NORMAL,
          WEAPON_TYPE_WHOKNOWS,
        );
      }
    });
  }

  private enemies(x: number, y: number, range: number, owner: MapPlayer) {
    const enemies: Unit[] = [];
    const at = Point.create(x, y);
    const grp = Group.fromRange(range, at);
    grp.for((u) => {
      if (!u.isAlive()) return;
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
