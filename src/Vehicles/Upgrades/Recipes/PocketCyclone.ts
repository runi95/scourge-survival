import { Effect, Item, MapPlayer, Timer, Unit } from "w3ts";
import { Vehicle } from "../../Vehicle";
import { TimerUtils } from "../../../Utility/TimerUtils";
import { Globals } from "../../../Utility/Globals";
import { weaponDummyAbilityIds } from "../../../Utility/WeaponDummyAbilityIds";
import { WeaponUpgradeRecipe } from "../../WeaponUpgradeRecipe";
import { RandomNumberGenerator } from "../../../Utility/RandomNumberGenerator";
import { OrderId } from "w3ts/globals/order";
import { Group } from "../../../Utility/Group";
import { StunUtils } from "../../../Utility/StunUtils";
import { AreaBurn } from "../../../Utility/AreaBurn";

const MULT = Math.PI / 180;

export class PocketCyclone extends WeaponUpgradeRecipe {
  public readonly cooldown = 60;
  public readonly itemTypeId = FourCC("I022");
  public readonly merchantItemTypeId = FourCC("I023");
  public readonly recipe: number[] = [FourCC("I00X"), FourCC("I0FD")];

  private readonly timers = new Map<number, Timer>();
  private readonly cyclones = new Map<number, Unit>();
  private readonly cycloneUnitTypeId: number = FourCC("n00H");
  private readonly crowFormAbilityId: number = FourCC("Amrf");

  public onAcquire(
    vehicle: Vehicle,
    owner: MapPlayer,
    _item: Item,
    itemId: number,
    weaponIndex: number,
  ): void {
    const t: Timer = TimerUtils.newTimer();
    this.timers.set(itemId, t);

    const tick = () => {
      vehicle.unit.startAbilityCooldown(
        weaponDummyAbilityIds[weaponIndex],
        this.cooldown,
      );
      this.spawnCyclone(vehicle, owner, itemId);
    };
    t.start(this.cooldown, true, tick);
    tick();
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

    // Its burn and its flings end with it
    const cyclone = this.cyclones.get(itemId);
    this.cyclones.delete(itemId);
    if (cyclone != null && cyclone.isAlive()) cyclone.kill();
  }

  private spawnCyclone(vehicle: Vehicle, owner: MapPlayer, itemId: number) {
    const spawnAngle = RandomNumberGenerator.random(0, 359) * MULT;
    const cyclone = Unit.create(
      owner,
      this.cycloneUnitTypeId,
      vehicle.unit.x + 160 * Math.cos(spawnAngle),
      vehicle.unit.y + 160 * Math.sin(spawnAngle),
    );
    cyclone.applyTimedLife(Globals.TIMED_LIFE_BUFF_ID, 45);
    cyclone.issueTargetOrder("move", vehicle.unit);
    this.cyclones.set(itemId, cyclone);
    // The Tornado's burn: every second while it lives, 90 to enemy units
    // within 125 of it and 30 out to 500
    AreaBurn.start({
      source: cyclone,
      around: cyclone,
      rings: [
        { radius: 125, damage: 90 },
        { radius: 500, damage: 30 },
      ],
      every: 1,
      air: true,
      ground: true,
    });

    const t = TimerUtils.newTimer();
    t.start(6, true, () => {
      if (!cyclone.isAlive()) {
        TimerUtils.releaseTimer(t);
        return;
      }

      if (cyclone.currentOrder !== OrderId.Move) {
        cyclone.issueTargetOrder("move", vehicle.unit);
      }

      const grp = Group.fromRange(300, cyclone.point);
      let hasStruck = false;
      grp.for((u) => {
        if (hasStruck) return;
        if (!u.isAlive()) return;
        if (!u.isVisible(owner)) return;
        if (!u.isEnemy(owner)) return;
        if (u.isUnitType(UNIT_TYPE_STRUCTURE)) return;

        hasStruck = true;
        this.flingUnit(u, cyclone);
      });
      grp.destroy();
    });
  }

  private flingUnit(unit: Unit, cyclone: Unit): void {
    StunUtils.stunUnit(unit.handle, 1.5);
    const baseHeight = unit.getflyHeight();
    if (unit.addAbility(this.crowFormAbilityId)) {
      unit.removeAbility(this.crowFormAbilityId);
    }

    const effect = Effect.createAttachment(
      "Abilities/Spells/NightElf/Cyclone/CycloneTarget.mdl",
      unit,
      "origin",
    );
    let ticks = 48;
    let damageTicks = 8;
    let angle = Math.atan2(unit.y - cyclone.y, unit.x - cyclone.x);
    const startRadius = Math.sqrt(
      Math.pow(unit.x - cyclone.x, 2) + Math.pow(unit.y - cyclone.y, 2),
    );
    const t = TimerUtils.newTimer();
    t.start(0.03125, true, () => {
      if (!cyclone.isAlive()) {
        this.endFling(unit, effect, baseHeight, 0, cyclone, false);
        TimerUtils.releaseTimer(t);
        return;
      }

      if (!unit.isAlive()) {
        this.endFling(unit, effect, baseHeight, 0, cyclone, true);
        TimerUtils.releaseTimer(t);
        return;
      }

      const pull = Math.min(1, (48 - ticks) * 0.104166666667);
      const radius = startRadius + (90 - startRadius) * pull;
      angle += -0.0833333333333 * Math.PI;

      unit.x = cyclone.x + radius * Math.cos(angle);
      unit.y = cyclone.y + radius * Math.sin(angle);
      BlzSetUnitFacingEx(unit.handle, (angle - Math.PI / 2) * bj_RADTODEG);
      unit.setflyHeight(
        baseHeight +
          180 * Math.sin(Math.PI * Math.min(1, (48 - ticks) * 0.0208333333333)),
        0,
      );

      if (--damageTicks <= 0) {
        cyclone.damageTarget(
          unit.handle,
          200,
          false,
          false,
          ATTACK_TYPE_NORMAL,
          DAMAGE_TYPE_MAGIC,
          WEAPON_TYPE_WHOKNOWS,
        );
        damageTicks = 8;
      }

      if (--ticks <= 0) {
        this.endFling(unit, effect, baseHeight, 0, cyclone, true);
        TimerUtils.releaseTimer(t);
      }
    });
  }

  private endFling(
    unit: Unit,
    effect: Effect,
    baseHeight: number,
    angle: number,
    cyclone: Unit,
    thrown: boolean,
  ): void {
    effect.destroy();
    if (!unit.isAlive()) return;

    unit.setflyHeight(baseHeight, 0);
    if (!thrown) return;

    const flying = unit.isUnitType(UNIT_TYPE_FLYING);
    for (let d = 250; d > 0; d -= 50) {
      const x = cyclone.x + d * Math.cos(angle);
      const y = cyclone.y + d * Math.sin(angle);
      if (flying || !IsTerrainPathable(x, y, PATHING_TYPE_WALKABILITY)) {
        unit.x = x;
        unit.y = y;
        return;
      }
    }
  }
}
