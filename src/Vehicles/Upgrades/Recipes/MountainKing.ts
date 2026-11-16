import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Vehicle } from "../../Vehicle";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { Group } from "../../../Utility/Group";

// Every 3 seconds a Storm Bolt (A040: 190, 1 s stun) at a random enemy within
// 600, and a Thunder Clap (A03Z) where the bolt lands
export class MountainKing extends WeaponUpgradeRecipe {
  public readonly cooldown = 3;
  public readonly itemTypeId = FourCC("I078");
  public readonly merchantItemTypeId = FourCC("I079");
  public readonly recipe: number[] = [FourCC("I05C"), FourCC("I05D")];

  private readonly timers = new Map<number, Timer>();
  private readonly dummyUnitId: number = FourCC("u000");
  private readonly abilityId: number = FourCC("A040");
  private readonly ability2Id: number = FourCC("A03Z");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const tick = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );

      const enemies: Unit[] = [];
      const grp = Group.fromRange(600, vehicle.unit.point);
      grp.for((u) => {
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        enemies.push(u);
      });
      grp.destroy();

      if (enemies.length === 0) return;

      const hx = vehicle.unit.x;
      const hy = vehicle.unit.y;
      const target =
        enemies[RandomNumberGenerator.random(0, enemies.length - 1)];
      {
        const dummy = Unit.create(owner, this.dummyUnitId, hx, hy);
        dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 3);
        dummy.addAbility(this.abilityId);
        dummy.issueTargetOrder("thunderbolt", target);
      }

      // The bolt flies at 1000 a second (Storm Bolt's missile speed) homing
      // on the target, also to where it fell if it dies on the way, and the
      // clap comes where it lands
      let bx = hx;
      let by = hy;
      let tx = target.x;
      let ty = target.y;
      const flight = TimerUtils.newTimer();
      flight.start(0.03, true, () => {
        if (target.typeId !== 0) {
          tx = target.x;
          ty = target.y;
        }
        const d = Math.sqrt((tx - bx) ** 2 + (ty - by) ** 2);
        if (d > 30) {
          bx += ((tx - bx) * 30) / d;
          by += ((ty - by) * 30) / d;
          return;
        }
        TimerUtils.releaseTimer(flight);

        const dummy = Unit.create(owner, this.dummyUnitId, tx, ty);
        dummy.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 1);
        dummy.addAbility(this.ability2Id);
        dummy.issueImmediateOrder("thunderclap");
        Effect.create(
          "Abilities/Spells/Human/ThunderClap/ThunderClapCaster.mdl",
          tx,
          ty,
        ).destroy();
      });
    };

    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);
    t.start(this.cooldown, true, tick);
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
