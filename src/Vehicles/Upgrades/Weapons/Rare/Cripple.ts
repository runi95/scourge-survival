import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { TimerUtils } from "../../../../Utility/TimerUtils";
import { Vehicle } from "../../../Vehicle";
import { VehicleUpgradeRarity } from "../../../VehicleUpgradeRarity";
import { WeaponUpgrade } from "../../../WeaponUpgrade";
import { Globals } from "../../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../../Utility/WeaponDummyAbilityIds";
import { RandomNumberGenerator } from "../../../../Utility/RandomNumberGenerator";
import { Group } from "../../../../Utility/Group";
import { Race } from "../../../../Game/Race";

// Every 2 s a dummy casts Cripple (A03P: -50% movement and attack speed for
// 3 s) on an enemy unit within 600, those not crippled yet first. Once the
// Cripple can be seen on it, the hero deals it 150 over the 3 s, 25 every
// 0.5 s (the first at once), for as long as it lives
export class Cripple extends WeaponUpgrade {
  public readonly rarity = VehicleUpgradeRarity.RARE;
  public readonly race = Race.UNDEAD;
  public readonly icon = "ReplaceableTextures/CommandButtons/BTNCripple.blp";
  public readonly cost = 300;
  public readonly cooldown = 2.25;
  public readonly itemTypeId = FourCC("I04O");
  public readonly description = (
    level: number,
  ) => `Cripples a nearby enemy unit.

Damage: |cffffcc00150 over 3s|r
Cooldown: |cffffcc002s|r
Range: |cffffcc00600|r
Duration: |cffffcc003s|r
Targets: |cffffcc00air & ground|r
Damage type: |cffffcc00spell|r`;

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly crippleAbilityId: number = FourCC("A03P");
  private readonly crippleBuffId: number = FourCC("Bcri");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const cripple = () => {
      // Enemies that are not crippled yet go first
      const fresh: Unit[] = [];
      const crippled: Unit[] = [];
      const grp = Group.fromRange(600, vehicle.unit.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        if (u.getAbilityLevel(this.crippleBuffId) > 0) crippled.push(u);
        else fresh.push(u);
      });
      grp.destroy();

      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const enemies = fresh.length > 0 ? fresh : crippled;
      if (enemies.length === 0) return;

      const { x, y } = vehicle.unit;
      const target =
        enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
      const dummy = Unit.create(owner, this.dummyUnitId, x, y);
      dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
      dummy.addAbility(this.crippleAbilityId);
      dummy.issueTargetOrder(OrderId.Cripple, target);
      this.wither(vehicle.unit, target);
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, cripple);
    cripple();
  }

  // The 150 once the Cripple is on the target, so that it never dies before
  // the spell shows: looked for every 0.1 s, given up after 1 s without it
  // (the cast refused)
  private wither(hero: Unit, target: Unit) {
    let waited = 0;
    let dealt = 0;
    const t = TimerUtils.newTimer();
    const burn = () => {
      if (!target.isAlive() || dealt >= 6) {
        TimerUtils.releaseTimer(t);
        return;
      }
      dealt++;
      hero.damageTarget(
        target.handle,
        30, // x6
        false,
        false,
        ATTACK_TYPE_NORMAL,
        DAMAGE_TYPE_MAGIC,
        WEAPON_TYPE_WHOKNOWS,
      );
    };
    t.start(0.1, true, () => {
      if (target.isAlive() && target.getAbilityLevel(this.crippleBuffId) > 0) {
        t.start(0.5, true, burn);
        burn();
        return;
      }
      waited += 0.1;
      if (!target.isAlive() || waited >= 1) TimerUtils.releaseTimer(t);
    });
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
}
