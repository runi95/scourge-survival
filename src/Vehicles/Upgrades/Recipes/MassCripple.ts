import { Item, MapPlayer, Timer, Unit } from "w3ts";
import { OrderId } from "w3ts/globals/order";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { Group } from "../../../Utility/Group";

// Cripple's cast (A03P) at 3 different enemy units within 600 of the hero
// every 2 seconds, enemies that are not crippled yet first; fewer when there
// are fewer enemies. As with Cripple, once the Cripple can be seen on an enemy
// the hero deals it 150, 25 every 0.5 s (the first at once), for as long as it
// lives
export class MassCripple extends WeaponUpgradeRecipe {
  public readonly cooldown = 2;
  public readonly itemTypeId = FourCC("I0F4");
  public readonly merchantItemTypeId = FourCC("I0F5");
  public readonly recipe: number[] = [FourCC("I04O"), FourCC("I04O")];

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
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    const cripple = () => {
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

      const targets: Unit[] = [];
      for (const enemies of [fresh, crippled]) {
        while (targets.length < 3 && enemies.length > 0) {
          const i = RandomNumberGenerator.random(0, enemies.length - 1);
          targets.push(enemies[i]);
          enemies[i] = enemies[enemies.length - 1];
          enemies.pop();
        }
      }

      const { x, y } = vehicle.unit;
      for (const target of targets) {
        const dummy = Unit.create(owner, this.dummyUnitId, x, y);
        dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
        dummy.addAbility(this.crippleAbilityId);
        dummy.issueTargetOrder(OrderId.Cripple, target);
        this.wither(vehicle.unit, target);
      }
    };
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
        25, // x6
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
