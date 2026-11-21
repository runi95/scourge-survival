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

// On purchase and every 20 seconds a dummy at the hero channels Earthquake
// (A06D) on the enemy ground unit within 900 with the most enemy ground units
// within 300 of it. From 0.5 s on, for 8 s, the ground there slows enemy
// ground units within 300 by 75% (the ability's own) and every second they
// take 60 from the hero (Earthquake itself only hurts buildings). Nothing is
// cast with no enemy ground unit in range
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
  ) => `Every 20 seconds the ground splits under the largest group of enemy ground units near your hero. For 8 seconds it shakes, slowing every enemy ground unit on it and damaging them every second.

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
      if (enemies.length === 0) return;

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

      const { x, y } = target;
      const dummy = Unit.create(owner, this.dummyUnitId, hero.x, hero.y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 10);
      dummy.addAbility(this.earthquakeAbilityId);
      if (!dummy.issueOrderAt(OrderId.Earthquake, x, y)) return;

      let pulses = 0;
      const shake = TimerUtils.newTimer();
      const pulse = () => {
        pulses++;
        for (const u of this.enemies(x, y, 300, owner)) {
          vehicle.unit.damageTarget(
            u.handle,
            60,
            false,
            false,
            ATTACK_TYPE_NORMAL,
            DAMAGE_TYPE_MAGIC,
            WEAPON_TYPE_WHOKNOWS,
          );
        }
        if (pulses < 8) shake.start(1, false, pulse);
        else TimerUtils.releaseTimer(shake);
      };
      shake.start(0.5, false, pulse);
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
